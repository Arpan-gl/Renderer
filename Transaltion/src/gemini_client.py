"""Translation client supporting Google Gemini API and Ollama"""

import os
import time
import re
from typing import Any, Dict, List, Optional

import requests
import google.generativeai as genai
from google.generativeai import types as genai_types

from src.languages import language_orchestrator
from src.languages.base import LanguageConfig
from src.languages.hindi.text_processing import map_devanagari_to_english_numbers


def _env_flag(name: str, default: bool = False) -> bool:
    """Return True if the environment variable is set to a truthy value."""
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


class TranslationClientError(Exception):
    """Base exception for translation client errors"""
    pass


class TranslationAPIError(TranslationClientError):
    """Exception for API-related errors"""
    pass


class TranslationRateLimitError(TranslationClientError):
    """Exception for rate limit errors"""
    pass


class TranslationClient:
    """Client for translating text using Google Gemini API or Ollama"""
    
    def __init__(
        self,
        model_type: str = "gemini",
        model_name: Optional[str] = None,
        api_key: Optional[str] = None,
        device: Optional[str] = None,
        ollama_url: str = "http://localhost:11434",
        enable_batch: Optional[bool] = None,
    ):
        """
        Initialize the translation client.
        
        Args:
            model_type: Type of model to use ("gemini" or "ollama")
            model_name: Name of the model (default: gemini-2.5-flash for Gemini, gemma:latest for Ollama)
            api_key: Google Gemini API key (required for Gemini)
            device: Not used currently
            ollama_url: URL for Ollama server (default: http://localhost:11434)
        """
        self.model_type = model_type.lower()
        self.supports_batch_translation = False
        self._batch_requested = False
        self._language_cache: Dict[str, LanguageConfig] = {}
        
        if self.model_type not in ["gemini", "ollama"]:
            raise TranslationClientError(
                f"Unsupported model type: {model_type}. Use 'gemini' or 'ollama'."
            )
        
        if self.model_type == "gemini":
            # Get API key from parameter or environment
            self.api_key = api_key or os.environ.get('GEMINI_API_KEY')
            if not self.api_key:
                raise TranslationClientError(
                    "Gemini API key is required. Set GEMINI_API_KEY environment variable "
                    "or provide api_key parameter."
                )
            
            # Configure Gemini
            genai.configure(api_key=self.api_key)
            
            # Use gemini-2.5-flash as default (fastest production model with full quality)
            self.model_name = model_name or "gemini-2.5-flash"
            
            # Initialize the model
            try:
                self.model = genai.GenerativeModel(self.model_name)
                print(f"[Gemini] Initialized model: {self.model_name}")
            except Exception as e:
                raise TranslationClientError(f"Failed to initialize Gemini model: {e}")
            if enable_batch is None:
                enable_batch = _env_flag("GEMINI_ENABLE_BATCH", False)
            self._batch_requested = bool(enable_batch)
            if self._batch_requested and not hasattr(self.model, 'batch_generate_content'):
                print("[Gemini] Batch translation requested but not supported by current SDK; disabling.")
                self._batch_requested = False

            self.supports_batch_translation = self._batch_requested
            if self.supports_batch_translation:
                print("[Gemini] Experimental batch translation enabled (may impact latency).")
        
        elif self.model_type == "ollama":
            self.ollama_url = ollama_url
            self.model_name = model_name or "gemma:latest"
            
            # Verify Ollama is accessible
            try:
                response = requests.get(f"{self.ollama_url}/api/tags", timeout=5)
                if response.status_code != 200:
                    raise TranslationClientError(
                        f"Ollama server at {self.ollama_url} returned status {response.status_code}"
                    )
                print(f"[Ollama] Connected to {self.ollama_url}, using model: {self.model_name}")
            except requests.exceptions.RequestException as e:
                raise TranslationClientError(
                    f"Failed to connect to Ollama at {self.ollama_url}. "
                    f"Make sure Ollama is running. Error: {e}"
                )
            self.supports_batch_translation = False
    
    def translate(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        context: str = "",
        element_type: str = "text",
        max_retries: int = 3,
        retry_delay: float = 1.0
    ) -> str:
        """
        Translate text from source language to target language.
        
        Args:
            text: Text to translate
            source_lang: Source language (e.g., "English", "Hindi")
            target_lang: Target language (e.g., "English", "Hindi")
            context: Additional context for translation
            element_type: Type of element being translated
            max_retries: Maximum number of retry attempts
            retry_delay: Delay between retries in seconds
            
        Returns:
            Translated text
            
        Raises:
            TranslationAPIError: If translation fails
            TranslationRateLimitError: If rate limit is exceeded
        """
        if not text or not text.strip():
            return text
        
        # Check if original text contains Roman numerals
        has_roman_numerals = self._contains_roman_numerals(text)
        
        # Build the translation prompt
        prompt = self._build_prompt(text, source_lang, target_lang, context, element_type, has_roman_numerals)
        
        # Route to appropriate translation method
        translated = None
        if self.model_type == "gemini":
            translated = self._translate_gemini(prompt, target_lang, max_retries, retry_delay)
        elif self.model_type == "ollama":
            translated = self._translate_ollama(prompt, target_lang, max_retries, retry_delay)
        else:
            raise TranslationClientError(f"Unknown model type: {self.model_type}")
        
        return translated
    
    def _translate_gemini(
        self,
        prompt: str,
        target_lang: str,
        max_retries: int = 3,
        retry_delay: float = 1.0
    ) -> str:
        """Translate using Gemini API."""
        last_error = None
        language_config = self._get_language_config(target_lang)
        for attempt in range(max_retries):
            try:
                response = self.model.generate_content(prompt)
                raw_text = self._extract_response_text(response)
                if not raw_text:
                    raise TranslationAPIError("Empty response from Gemini API")

                translated = self._normalize_model_output(raw_text, prompt, language_config)

                if not language_config.validate_output(translated):
                    if attempt < max_retries - 1:
                        print(f"[Warning] Mixed language detected, retrying translation...")
                        time.sleep(retry_delay)
                        continue
                    else:
                        print(f"[Warning] Translation contains mixed language after {max_retries} attempts")
                return translated

            except Exception as e:
                last_error = e
                error_msg = str(e).lower()
                
                # Check for rate limit errors
                if "quota" in error_msg or "rate limit" in error_msg or "429" in error_msg:
                    if attempt < max_retries - 1:
                        wait_time = retry_delay * (2 ** attempt)  # Exponential backoff
                        print(f"[Rate Limit] Waiting {wait_time:.1f}s before retry {attempt + 2}/{max_retries}...")
                        time.sleep(wait_time)
                        continue
                    else:
                        raise TranslationRateLimitError(f"Rate limit exceeded: {e}")
                
                # Check for other API errors
                if "api" in error_msg or "key" in error_msg:
                    raise TranslationAPIError(f"API error: {e}")
                
                # Generic retry for other errors
                if attempt < max_retries - 1:
                    print(f"[Translation Error] Attempt {attempt + 1}/{max_retries} failed: {e}")
                    time.sleep(retry_delay)
                    continue
        
        # All retries failed
        raise TranslationAPIError(f"Translation failed after {max_retries} attempts: {last_error}")
    
    def _translate_ollama(
        self,
        prompt: str,
        target_lang: str,
        max_retries: int = 3,
        retry_delay: float = 1.0
    ) -> str:
        """Translate using Ollama API (non-parallel, sequential processing)."""
        last_error = None
        language_config = self._get_language_config(target_lang)
        for attempt in range(max_retries):
            try:
                response = requests.post(
                    f"{self.ollama_url}/api/generate",
                    json={
                        "model": self.model_name,
                        "prompt": prompt,
                        "stream": False
                    },
                    timeout=120  # 2 minute timeout for local model
                )
                
                if response.status_code != 200:
                    raise TranslationAPIError(
                        f"Ollama returned status {response.status_code}: {response.text}"
                    )
                
                result = response.json()
                translated = result.get("response", "").strip()
                
                if not translated:
                    raise TranslationAPIError("Empty response from Ollama")
                
                # Remove duplicate consecutive lines
                translated = self._remove_duplicate_lines(translated)
                # Clean unwanted additions from model
                translated = self._clean_model_additions(translated, prompt)
                translated = language_config.postprocess_text(translated)
                if not language_config.validate_output(translated):
                        if attempt < max_retries - 1:
                            print(f"[Warning] Mixed language detected, retrying translation...")
                            time.sleep(retry_delay)
                            continue
                        else:
                            print(f"[Warning] Translation contains mixed language after {max_retries} attempts")
                return translated
                
            except requests.exceptions.Timeout as e:
                last_error = e
                if attempt < max_retries - 1:
                    print(f"[Ollama Timeout] Attempt {attempt + 1}/{max_retries} timed out, retrying...")
                    time.sleep(retry_delay)
                    continue
                else:
                    raise TranslationAPIError(f"Ollama request timed out after {max_retries} attempts")
            
            except requests.exceptions.RequestException as e:
                last_error = e
                if attempt < max_retries - 1:
                    print(f"[Ollama Error] Attempt {attempt + 1}/{max_retries} failed: {e}")
                    time.sleep(retry_delay)
                    continue
                else:
                    raise TranslationAPIError(f"Ollama request failed: {e}")
            
            except Exception as e:
                last_error = e
                if attempt < max_retries - 1:
                    print(f"[Translation Error] Attempt {attempt + 1}/{max_retries} failed: {e}")
                    time.sleep(retry_delay)
                    continue
        
        # All retries failed
        raise TranslationAPIError(f"Translation failed after {max_retries} attempts: {last_error}")

    def _get_language_config(self, language: Optional[str]) -> LanguageConfig:
        key = (language or "__default__").lower()
        config = self._language_cache.get(key)
        if config is None:
            config = language_orchestrator.get_config(language)
            self._language_cache[key] = config
        return config

    def _translate_gemini_batch(
        self,
        prompts: List[str],
        target_langs: List[str],
        max_retries: int = 2,
        retry_delay: float = 1.0
    ) -> List[str]:
        if not prompts:
            return []
        if len(prompts) != len(target_langs):
            raise TranslationClientError("Prompts and target languages length mismatch for batch translation")

        last_error: Optional[Exception] = None
        for attempt in range(max_retries):
            try:
                request_payloads = []
                for prompt in prompts:
                    user_content = genai_types.Content(
                        role="user",
                        parts=[genai_types.Part(text=prompt)]
                    )
                    request_payloads.append(
                        genai_types.GenerateContentRequest(contents=[user_content])
                    )

                responses = self.model.batch_generate_content(requests=request_payloads)
                if hasattr(responses, "result"):
                    responses = responses.result()
                response_list = list(responses)
                if len(response_list) != len(prompts):
                    raise TranslationAPIError("Gemini batch response count mismatch")

                outputs: List[str] = []
                for response, prompt_text, target_lang in zip(response_list, prompts, target_langs):
                    language_config = self._get_language_config(target_lang)
                    raw_text = self._extract_response_text(response)
                    if not raw_text:
                        raise TranslationAPIError("Gemini batch returned empty response")
                    translated = self._normalize_model_output(raw_text, prompt_text, language_config)
                    if not language_config.validate_output(translated):
                        print("[Warning] Mixed language detected in batch response; using raw translation.")
                    outputs.append(translated)
                return outputs
            except Exception as exc:
                last_error = exc
                if attempt < max_retries - 1:
                    wait_time = retry_delay * (attempt + 1)
                    time.sleep(wait_time)
                    continue
                break

        raise TranslationAPIError(f"Gemini batch translation failed: {last_error}")

    def translate_many(
        self,
        batch_requests: List[Dict[str, Any]],
        max_batch_size: int = 8,
        max_retries: int = 3,
    ) -> List[str]:
        if not batch_requests:
            return []

        if self.model_type != "gemini" or not self.supports_batch_translation:
            return [
                self.translate(
                    text=req.get("text", ""),
                    source_lang=req.get("source_lang", ""),
                    target_lang=req.get("target_lang", ""),
                    context=req.get("context", ""),
                    element_type=req.get("element_type", "text"),
                )
                for req in batch_requests
            ]

        outputs: List[str] = ["" for _ in batch_requests]

        chunk_meta: List[Dict[str, Any]] = []
        chunk_indices: List[int] = []

        def process_chunk() -> None:
            if not chunk_meta:
                return
            prompts = [meta["prompt"] for meta in chunk_meta]
            target_langs = [meta["target_lang"] for meta in chunk_meta]
            try:
                translations = self._translate_gemini_batch(prompts, target_langs, max_retries=max_retries)
                for text, meta, idx in zip(translations, chunk_meta, chunk_indices):
                    outputs[idx] = text
            except Exception:
                for meta, idx in zip(chunk_meta, chunk_indices):
                    req = meta["request"]
                    outputs[idx] = self.translate(
                        text=req.get("text", ""),
                        source_lang=req.get("source_lang", ""),
                        target_lang=req.get("target_lang", ""),
                        context=req.get("context", ""),
                        element_type=req.get("element_type", "text"),
                    )
            finally:
                chunk_meta.clear()
                chunk_indices.clear()

        for idx, req in enumerate(batch_requests):
            text = req.get("text", "")
            if not text or not text.strip():
                outputs[idx] = text
                continue

            prompt = self._build_prompt(
                text,
                req.get("source_lang", ""),
                req.get("target_lang", ""),
                req.get("context", ""),
                req.get("element_type", "text"),
                self._contains_roman_numerals(text),
            )

            chunk_meta.append({
                "prompt": prompt,
                "target_lang": req.get("target_lang", ""),
                "request": req,
            })
            chunk_indices.append(idx)

            if len(chunk_meta) >= max_batch_size:
                process_chunk()

        process_chunk()

        return outputs
    
    def _remove_duplicate_lines(self, text: str) -> str:
        """
        Remove duplicate consecutive lines from translated text.
        This handles AI model hallucinations that repeat content.
        
        IMPORTANT: Only removes EXACT duplicates, not similar lines with different
        suffixes/numbers (e.g., "Volume I" vs "Volume II" should both be kept).
        
        Args:
            text: Translated text that may contain duplicate lines
            
        Returns:
            Text with duplicate consecutive lines removed
        """
        if not text or '\n' not in text:
            return text
        
        lines = text.split('\n')
        deduplicated = []
        prev_line = None
        
        for line in lines:
            stripped = line.strip()
            
            # Skip empty lines comparison
            if not stripped:
                deduplicated.append(line)
                prev_line = line
                continue
            
            # Only remove EXACT duplicates
            if prev_line is None:
                deduplicated.append(line)
                prev_line = line
            else:
                prev_stripped = prev_line.strip()
                
                # Only skip if EXACTLY identical
                # DO NOT use similarity checking as it incorrectly removes
                # lines that differ only in numbers/suffixes (e.g., Volume I, II, III)
                if stripped == prev_stripped:
                    continue
                
                deduplicated.append(line)
                prev_line = line
        
        return '\n'.join(deduplicated)
    
    def _clean_model_additions(self, translated: str, prompt: str) -> str:
        """
        Clean unwanted additions from model output.
        Only keeps formatting markers if they existed in the original input.
        
        Args:
            translated: Translated text from model
            prompt: Original prompt containing the input text
            
        Returns:
            Cleaned translation
        """
        # Extract original text from prompt
        original_text = ""
        lines = prompt.split('\n')
        capturing = False
        for line in lines:
            if line.strip() == "TEXT TO TRANSLATE:":
                capturing = True
                continue
            if capturing:
                if line.strip() == "---":
                    if not original_text:
                        continue  # Skip first ---
                    else:
                        break  # End of text
                if original_text:
                    original_text += "\n"
                original_text += line
        
        # Check if original has specific markers
        has_double_dash = "--" in original_text
        has_triple_dash = "---" in original_text
        has_markdown_code = "```" in original_text
        
        # Clean unwanted additions from translated text
        cleaned = translated
        
        # Remove common model additions
        prefixes_to_remove = [
            "Here is the translation:",
            "Translation:",
            "Translated text:",
            "The translation is:",
            "Here's the translation:",
            "Output:",
            "Result:",
        ]
        
        for prefix in prefixes_to_remove:
            if cleaned.lower().startswith(prefix.lower()):
                cleaned = cleaned[len(prefix):].lstrip()
                cleaned = cleaned.lstrip(':').lstrip()
        
        # Remove markdown code blocks if not in original
        if not has_markdown_code:
            cleaned = cleaned.replace('```', '').strip()
        
        # Remove standalone dash lines if not in original
        if not has_triple_dash and not has_double_dash:
            lines = cleaned.split('\n')
            filtered_lines = []
            for line in lines:
                stripped = line.strip()
                # Skip lines that are just dashes
                if stripped and all(c in '-—–' for c in stripped) and len(stripped) > 1:
                    continue
                filtered_lines.append(line)
            cleaned = '\n'.join(filtered_lines)
        elif not has_triple_dash and has_double_dash:
            # Only remove triple dashes, keep double dashes
            lines = cleaned.split('\n')
            filtered_lines = []
            for line in lines:
                stripped = line.strip()
                if stripped == '---' or (stripped and all(c == '-' for c in stripped) and len(stripped) > 2):
                    continue
                filtered_lines.append(line)
            cleaned = '\n'.join(filtered_lines)
        
        # Remove leading/trailing quotes if added by model
        if cleaned.startswith('"') and cleaned.endswith('"'):
            cleaned = cleaned[1:-1]
        elif cleaned.startswith("'") and cleaned.endswith("'"):
            cleaned = cleaned[1:-1]
        
        return cleaned.strip()
    
    def _lines_are_similar(self, line1: str, line2: str, threshold: float = 0.7) -> bool:
        """
        Check if two lines are similar enough to be considered duplicates.
        Uses word-level comparison.
        
        Args:
            line1: First line
            line2: Second line
            threshold: Similarity threshold (0-1)
            
        Returns:
            True if lines are similar enough to be duplicates
        """
        words1 = set(line1.split())
        words2 = set(line2.split())
        
        if not words1 or not words2:
            return False
        
        # Calculate Jaccard similarity
        intersection = len(words1 & words2)
        union = len(words1 | words2)
        
        if union == 0:
            return False
        
        similarity = intersection / union
        return similarity >= threshold

    def _map_devanagari_to_english_numbers(self, text: str) -> str:
        """Convert Devanagari numerals in text to English numerals."""
        if not text:
            return text
        return map_devanagari_to_english_numbers(text)
    
    def _contains_roman_numerals(self, text: str) -> bool:
        """
        Check if text contains Roman numerals.
        
        Args:
            text: Text to check
            
        Returns:
            True if text contains Roman numerals
        """
        # Pattern for Roman numerals (standalone or with punctuation)
        # Matches I, II, III, IV, V, VI, VII, VIII, IX, X, etc.
        roman_pattern = r'\b[IVXLCDM]+\b'
        return bool(re.search(roman_pattern, text, re.IGNORECASE))
    
    def _extract_response_text(self, response: Any) -> str:
        if response is None:
            return ""
        direct = getattr(response, 'text', None)
        if direct:
            return str(direct).strip()

        parts: List[str] = []
        candidates = getattr(response, 'candidates', None) or []
        for candidate in candidates:
            content = getattr(candidate, 'content', None)
            if not content:
                continue
            for part in getattr(content, 'parts', []) or []:
                text = getattr(part, 'text', None)
                if text:
                    parts.append(str(text))
        return "\n".join(parts).strip()

    def _normalize_model_output(
        self,
        raw_text: str,
        prompt: str,
        language_config: LanguageConfig,
    ) -> str:
        translated = raw_text.strip()
        translated = self._remove_duplicate_lines(translated)
        translated = self._clean_model_additions(translated, prompt)
        translated = language_config.postprocess_text(translated) or ""
        return translated

    def _build_prompt(
        self,
        text: str,
        source_lang: str,
        target_lang: str,
        context: str,
        element_type: str,
        has_roman_numerals: bool = False
    ) -> str:
        """
        Build a translation prompt for Gemini.
        
        Args:
            text: Text to translate
            source_lang: Source language
            target_lang: Target language
            context: Additional context
            element_type: Type of element
            has_roman_numerals: Whether the input contains Roman numerals
            
        Returns:
            Formatted prompt string
        """
        language_config = self._get_language_config(target_lang)

        prompt_parts = [
            f"You are a professional translator. Translate the text from {source_lang} to {target_lang}.",
            "",
            "CRITICAL INSTRUCTIONS:",
            "1. Return ONLY the translated text, nothing else",
            "2. Do NOT add explanations, notes, or commentary",
            "3. Do NOT include phrases like 'Here is the translation:' or 'Translation:'",
            "4. Do NOT wrap the output in quotes or markdown",
            "5. Preserve the exact formatting, line breaks, and structure",
            "6. Maintain the same tone and style as the original",
        ]
        
        language_instructions = language_config.get_prompt_instructions()
        if language_instructions:
            prompt_parts.extend(language_instructions)
        else:
            prompt_parts.extend([
                "7. Translate naturally into the target language",
                "8. Numbers can remain in English/Arabic numerals (0-9)",
            ])

        prompt_parts.extend([
            "9. CRITICAL: Do NOT repeat any words or lines unless they appear multiple times in the original",
            "10. Each line/phrase in the original should appear EXACTLY ONCE in the translation",
            "12. NEVER duplicate translated content - one input line = one output line",
            "14. Keep proper nouns recognizable",
        ])
        
        # Add Roman numeral preservation instruction if needed
        if has_roman_numerals:
            prompt_parts.append(
                "15. ROMAN NUMERALS: Preserve Roman numerals (I, II, III, IV, V, etc.) EXACTLY as they appear in the original - do NOT convert them"
            )
        
        if context:
            prompt_parts.extend([
                "",
                f"CONTEXT (for understanding only, do not translate this): {context}"
            ])
        
        if element_type and element_type != "text":
            prompt_parts.append(f"This is a {element_type} element.")
        
        prompt_parts.extend([
            "",
            "TEXT TO TRANSLATE:",
            "---",
            text,
            "---",
            "",
            "Provide only the translation below (no additional text):"
        ])
        
        return "\n".join(prompt_parts)


# Backward compatibility aliases
GeminiClient = TranslationClient
GeminiClientError = TranslationClientError
GeminiAPIError = TranslationAPIError
GeminiRateLimitError = TranslationRateLimitError
