import os
import time
import json
import tempfile
import logging
from typing import List, Optional, Dict
from dotenv import load_dotenv
load_dotenv()

# Basic logging configuration
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Dedicated usage logger (writes structured JSON to a file)
_USAGE_LOG_PATH = os.environ.get("GEMINI_USAGE_LOG", "gemini_api_usage.log")
usage_logger = logging.getLogger("gemini.usage")
if not usage_logger.handlers:
    try:
        _fh = logging.FileHandler(_USAGE_LOG_PATH, encoding="utf-8")
        _fh.setLevel(logging.INFO)
        _fh.setFormatter(logging.Formatter('%(asctime)s - %(levelname)s - %(message)s'))
        usage_logger.addHandler(_fh)
        usage_logger.setLevel(logging.INFO)
    except Exception:
        # Fallback: avoid crashing if file cannot be created
        pass

def _extract_usage_metadata(usage_obj: Optional[object]) -> Dict[str, int]:
    """Normalize usage metadata from either google.generativeai or google.genai responses."""
    if not usage_obj:
        return {}
    # Try dict-like
    try:
        if isinstance(usage_obj, dict):
            return {
                "prompt_tokens": int(usage_obj.get("prompt_token_count") or usage_obj.get("input_tokens") or 0),
                "output_tokens": int(usage_obj.get("candidates_token_count") or usage_obj.get("output_tokens") or 0),
                "total_tokens": int(usage_obj.get("total_token_count") or usage_obj.get("total_tokens") or 0),
            }
    except Exception:
        pass
    # Try attribute access
    out: Dict[str, int] = {}
    for k_attr, k_norm in (
        ("prompt_token_count", "prompt_tokens"),
        ("candidates_token_count", "output_tokens"),
        ("total_token_count", "total_tokens"),
        ("input_tokens", "prompt_tokens"),
        ("output_tokens", "output_tokens"),
        ("total_tokens", "total_tokens"),
    ):
        try:
            v = getattr(usage_obj, k_attr, None)
            if v is not None:
                out[k_norm] = int(v)
        except Exception:
            pass
    return out

def log_gemini_usage(context: str, model: str, usage_metadata: Optional[object], *, latency_ms: Optional[int] = None, request_id: Optional[str] = None, extra: Optional[Dict[str, object]] = None) -> None:
    """Log a single, structured Gemini usage record to both the module logger and file logger.

    This function is resilient to different SDKs (google.generativeai vs google.genai) and metadata shapes.
    """
    usage = _extract_usage_metadata(usage_metadata)
    record = {
        "event": "gemini_usage",
        "context": context,
        "model": model,
        "prompt_tokens": usage.get("prompt_tokens", 0),
        "output_tokens": usage.get("output_tokens", 0),
        "total_tokens": usage.get("total_tokens", 0),
    }
    if latency_ms is not None:
        record["latency_ms"] = int(latency_ms)
    if request_id:
        record["request_id"] = request_id
    if extra:
        # Do not overwrite core keys
        for k, v in extra.items():
            if k not in record:
                record[k] = v
    try:
        usage_logger.info(json.dumps(record, ensure_ascii=False))
    except Exception:
        # Fallback to plain text
        usage_logger.info(f"{record}")
    # Also emit a concise human-readable line to the normal logger
    logger.info(
        f"Gemini usage [{context}] model={model} tokens(p/o/t)="
        f"{record['prompt_tokens']}/{record['output_tokens']}/{record['total_tokens']}"
        + (f" latency_ms={record['latency_ms']}" if 'latency_ms' in record else "")
    )

# Use google.generativeai SDK
try:
    import google.generativeai as genai
    from google.generativeai import types as genai_types
    
    logger.info("Successfully imported google.generativeai SDK.")
except ImportError:
    genai = None
    genai_types = None
    logger.error("Google GenAI SDK not found. Install with: pip install -U google-generativeai")

class GeminiClient:
    """
    A client for interacting with the Google Gemini API, with a focus on
    batch processing and a reliable sequential fallback.
    """
    def __init__(self, api_key: Optional[str] = None, max_retries: int = 3):
        """Initialize Gemini client with API key from param or environment."""
        if genai is None:
            raise ImportError("Google GenAI SDK not found. Please install it to use this client.")

        self.api_key = api_key or os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        if not self.api_key:
            raise ValueError("No API key provided. Set either GEMINI_API_KEY or GOOGLE_API_KEY environment variable.")
        
        # Configure the SDK
        genai.configure(api_key=self.api_key)
        
        self.max_retries = max_retries
        # FIX 1: Use a valid, publicly available model name.
        self.model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
        logger.info(f"GeminiClient initialized with model: {self.model}")

        # Optional: enable MLflow autologging for Gemini if available and requested
        if os.environ.get("GEMINI_MLFLOW_AUTOLOG", "0").lower() in ("1", "true", "yes", "on"):
            try:
                import mlflow  # type: ignore
                # Many MLflow versions expose genai autologging as mlflow.gemini.autolog()
                if hasattr(mlflow, "gemini") and hasattr(mlflow.gemini, "autolog"):
                    mlflow.gemini.autolog()
                    logger.info("Enabled MLflow Gemini autologging.")
            except Exception as _e:
                logger.warning(f"MLflow autologging not enabled: {_e}")
        
    def set_model(self, model_name: str):
        """Change the model being used."""
        self.model = model_name
        logger.info(f"Model changed to: {self.model}")

    def submit_async_batch(self, payloads: List[str], model: Optional[str] = None, display_name: Optional[str] = None) -> List[str]:
        """Process a batch of prompts using the current SDK's batch capabilities."""
        if not payloads:
            raise ValueError("No payloads provided for batch submission.")
        
        model_name = model or self.model
        model = genai.GenerativeModel(model_name)
        
        # Prepare the requests
        try:
            # Create a list of generation tasks
            tasks = []
            for payload in payloads:
                # Optional: pre-count tokens (can be toggled by env)
                if os.environ.get("GEMINI_COUNT_TOKENS_BEFORE", "0").lower() in ("1", "true", "yes", "on"):
                    try:
                        ct = model.count_tokens({"text": payload})
                        log_gemini_usage(
                            context="count_tokens.batch",
                            model=model_name,
                            usage_metadata={"prompt_token_count": getattr(ct, "total_tokens", None) or getattr(ct, "total_tokens", 0)},
                            extra={"payload_chars": len(payload)}
                        )
                    except Exception:
                        pass
                start = time.time()
                resp = model.generate_content(
                    {"text": payload},
                    generation_config=genai.types.GenerationConfig(
                        temperature=0.3
                    )
                )
                latency_ms = int((time.time() - start) * 1000)
                try:
                    log_gemini_usage(
                        context="generate.batch",
                        model=model_name,
                        usage_metadata=getattr(resp, "usage_metadata", None),
                        latency_ms=latency_ms,
                        request_id=getattr(resp, "request_id", None),
                        extra={"payload_chars": len(payload)}
                    )
                except Exception:
                    pass
                tasks.append(resp)
            
            # Run all tasks
            responses = []
            for task in tasks:
                try:
                    response = task
                    responses.append(response)
                except Exception as e:
                    logger.warning(f"Task failed: {e}")
                    responses.append(None)
            
            # Extract results
            results = []
            for response in responses:
                if response is None:
                    results.append("")
                else:
                    try:
                        results.append(response.text)
                    except (AttributeError, ValueError) as e:
                        logger.warning(f"Failed to extract text from response: {e}")
                        results.append("")
            
            return results
            
        except Exception as e:
            logger.error(f"Batch processing failed: {e}")
            raise

        # FIX 3: Parse results in the order they appear, as the API guarantees it.
        results: List[str] = []
        for line in file_content.splitlines():
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
                response = obj.get("response", {})
                candidates = response.get("candidates", [])
                if candidates and candidates[0].get("content"):
                    parts = candidates[0]["content"].get("parts", [])
                    if parts:
                        results.append(parts[0].get("text", ""))
            except (json.JSONDecodeError, KeyError, IndexError) as e:
                logger.warning(f"Failed to parse a result line from batch output: {e}")
                results.append("") # Append empty string for failed parses to maintain order
        
        return results

    def process_batch(self, prompts: List[str], **kwargs) -> List[str]:
        """
        Process a batch of prompts using the current SDK's batch capabilities.
        Falls back to sequential processing if batch mode fails.
        """
        if isinstance(prompts, str):
            prompts = [prompts]
        if not prompts:
            return []
        
        try:
            return self.submit_async_batch(prompts)
        except Exception as e:
            logger.warning(f"Batch mode failed: {e}. Falling back to sequential processing.")
            return self.process_sequential(prompts, **kwargs)

    def process_sequential(self, prompts: List[str], system_prompt: Optional[str] = None,
                           temperature: float = 0.5, max_output_tokens: int = 4096) -> List[str]:
        """Process prompts one by one as a fallback, with retries."""
        results = []
        for i, prompt in enumerate(prompts):
            full_prompt = f"{system_prompt}\n\n{prompt}" if system_prompt else prompt
            
            retry_count = 0
            while retry_count <= self.max_retries:
                try:
                    result = self._call_gemini_with_sdk(
                        full_prompt,
                        model=self.model,
                        temperature=temperature,
                        max_output_tokens=max_output_tokens
                    )
                    results.append(result)
                    break
                except Exception as e:
                    retry_count += 1
                    if retry_count > self.max_retries:
                        logger.error(f"Request {i+1} failed after {self.max_retries} retries: {e}")
                        results.append("") # Add empty string for failed requests
                        break
                    
                    wait_time = min(2 ** retry_count, 30) # Exponential backoff
                    logger.warning(f"Request {i+1} attempt {retry_count} failed. Retrying in {wait_time}s...")
                    time.sleep(wait_time)
        return results

    def _call_gemini_with_sdk(self, prompt_text: str, model: str, temperature: float, max_output_tokens: int) -> str:
        """Helper to make a single SDK call with proper configuration."""
        model_obj = genai.GenerativeModel(model)
        
        # FIX 4: Correctly apply generation parameters via GenerationConfig.
        generation_config = genai.types.GenerationConfig(
            temperature=temperature,
            max_output_tokens=max_output_tokens
        )
        # Optional: pre-count tokens (toggle via env)
        if os.environ.get("GEMINI_COUNT_TOKENS_BEFORE", "0").lower() in ("1", "true", "yes", "on"):
            try:
                ct = model_obj.count_tokens(prompt_text)
                log_gemini_usage(
                    context="count_tokens.single",
                    model=model,
                    usage_metadata={"prompt_token_count": getattr(ct, "total_tokens", None) or getattr(ct, "totalTokens", 0)},
                    extra={"payload_chars": len(prompt_text)}
                )
            except Exception:
                pass
        start = time.time()
        response = model_obj.generate_content(
            prompt_text,
            generation_config=generation_config
        )
        latency_ms = int((time.time() - start) * 1000)
        try:
            log_gemini_usage(
                context="generate.single",
                model=model,
                usage_metadata=getattr(response, "usage_metadata", None),
                latency_ms=latency_ms,
                request_id=getattr(response, "request_id", None),
                extra={"payload_chars": len(prompt_text)}
            )
        except Exception:
            pass
        
        try:
            return response.text
        except ValueError:
            # Handle cases where the response might be blocked
            logger.warning(f"Response for a prompt was blocked or empty. Full response: {response.prompt_feedback}")
            return ""