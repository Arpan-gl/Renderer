"""
Font Manager for PDF Reconstruction

Handles font loading, embedding, and substitution for target language characters.
Maps source fonts to ReportLab-compatible fonts with fallback support.
"""

from typing import Dict, Optional, Tuple, List
from dataclasses import dataclass
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.fonts import addMapping
import os
import glob
import platform

from src.languages import language_orchestrator


@dataclass
class FontMapping:
    """Mapping between source font and ReportLab font"""
    source_name: str
    reportlab_name: str
    supports_target_language: bool
    is_fallback: bool = False


class FontManager:
    """
    Manages font loading, embedding, and substitution for PDF reconstruction.
    
    Handles:
    - Font loading and registration with ReportLab
    - Font substitution for target language characters
    - Mapping source fonts to ReportLab-compatible fonts
    - Fallback fonts for missing or unsupported fonts
    """
    
    # Standard ReportLab fonts that support Latin characters
    STANDARD_FONTS = {
        'Helvetica': 'Helvetica',
        'Helvetica-Bold': 'Helvetica-Bold',
        'Helvetica-Oblique': 'Helvetica-Oblique',
        'Helvetica-BoldOblique': 'Helvetica-BoldOblique',
        'Times-Roman': 'Times-Roman',
        'Times-Bold': 'Times-Bold',
        'Times-Italic': 'Times-Italic',
        'Times-BoldItalic': 'Times-BoldItalic',
        'Courier': 'Courier',
        'Courier-Bold': 'Courier-Bold',
        'Courier-Oblique': 'Courier-Oblique',
        'Courier-BoldOblique': 'Courier-BoldOblique',
    }
    
    # Font families for better matching
    FONT_FAMILIES = {
        'sans-serif': ['Helvetica', 'Arial', 'Verdana', 'Calibri'],
        'serif': ['Times-Roman', 'Times New Roman', 'Georgia', 'Garamond'],
        'monospace': ['Courier', 'Courier New', 'Consolas', 'Monaco'],
    }
    
    def __init__(self):
        """Initialize FontManager with empty font registry"""
        self.font_mappings: Dict[str, FontMapping] = {}
        self.registered_fonts: set = set()
        self.font_variants: Dict[str, Dict[str, str]] = {}
        self.variant_to_family: Dict[str, str] = {}
        self.font_sources: Dict[str, Tuple[Optional[str], Optional[int]]] = {}
        self.language_fallbacks: Dict[str, str] = {'default': 'Helvetica'}
        self._language_font_candidates: Dict[str, List[str]] = {}
        self._language_font_inventory: Dict[str, List[str]] = {}
        self._system_font_dirs: Optional[List[str]] = None
        self._language_font_variants: Dict[str, Dict[str, str]] = {}
        self._language_variant_index: Dict[str, int] = {}
        self._initialize_standard_fonts()
        self._load_language_profiles()
        self._register_unicode_fonts()
        self._register_language_font_families()
        self._populate_language_font_inventories()
    
    def _initialize_standard_fonts(self):
        """Register standard ReportLab fonts"""
        for font_name in self.STANDARD_FONTS.keys():
            self.registered_fonts.add(font_name)
            self.font_sources.setdefault(font_name, (None, None))

    def _load_language_profiles(self) -> None:
        for config in language_orchestrator.get_all_configs():
            code = config.language_code.lower()
            preferred = config.preferred_font or self.language_fallbacks['default']
            self.language_fallbacks[code] = preferred
            self._language_font_candidates[code] = list(config.standard_fonts or [])
    
    def _register_unicode_fonts(self):
        """Register Unicode fonts that support Hindi/Devanagari"""
        # Try to find and register system fonts that support Hindi
        system = platform.system()
        
        font_paths = []
        
        if system == 'Windows':
            # Common Windows font paths
            windows_fonts = r'C:\Windows\Fonts'
            font_paths = [
                (os.path.join(windows_fonts, 'Nirmala.ttc'), 'NirmalaUI', 0),  # TTC file, use index 0
                (os.path.join(windows_fonts, 'NotoSans-Regular.ttf'), 'NotoSans', None),
                (os.path.join(windows_fonts, 'NotoSansDevanagari-Regular.ttf'), 'NotoSansDevanagari', None),
                (os.path.join(windows_fonts, 'mangal.ttf'), 'Mangal', None),
                (os.path.join(windows_fonts, 'arialuni.ttf'), 'ArialUnicodeMS', None),
                (os.path.join(windows_fonts, 'DejaVuSans.ttf'), 'DejaVuSans', None),
            ]
        elif system == 'Darwin':  # macOS
            font_paths = [
                ('/System/Library/Fonts/Supplemental/Arial Unicode.ttf', 'ArialUnicodeMS', None),
                ('/Library/Fonts/NotoSans-Regular.ttf', 'NotoSans', None),
            ]
        else:  # Linux
            font_paths = [
                ('/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', 'NotoSans', None),
                ('/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf', 'NotoSansDevanagari', None),
                ('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVuSans', None),
            ]
        
        # Try to register each font
        for font_info in font_paths:
            font_path = font_info[0]
            font_name = font_info[1]
            ttc_index = font_info[2] if len(font_info) > 2 else None
            
            if os.path.exists(font_path):
                try:
                    if ttc_index is not None:
                        # TTC file (TrueType Collection)
                        if self.register_font(font_path, font_name, subfont_index=ttc_index):
                            print(f"[FontManager] Registered Unicode font: {font_name} from TTC")
                    else:
                        if self.register_font(font_path, font_name):
                            print(f"[FontManager] Registered Unicode font: {font_name}")
                except Exception as e:
                    print(f"[FontManager] Failed to register {font_name}: {e}")
                    continue

    def _get_system_font_dirs(self) -> List[str]:
        """Return cached list of directories to search for fonts."""
        if self._system_font_dirs is not None:
            return self._system_font_dirs

        dirs: List[str] = []
        
        # Add project-specific font directories
        project_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        config_fonts = os.path.join(project_root, 'config', 'fonts')
        if os.path.exists(config_fonts):
            dirs.append(config_fonts)
            # Also add all subdirectories in config/fonts
            for root, d_names, f_names in os.walk(config_fonts):
                for d in d_names:
                    dirs.append(os.path.join(root, d))

        system = platform.system()

        if system == 'Windows':
            dirs.append(r'C:\Windows\Fonts')
            local_app_data = os.environ.get('LOCALAPPDATA')
            if local_app_data:
                dirs.append(os.path.join(local_app_data, 'Microsoft', 'Windows', 'Fonts'))
            user_profile = os.environ.get('USERPROFILE')
        elif system == 'Darwin':
            dirs.extend([
                '/System/Library/Fonts',
                '/Library/Fonts',
                os.path.expanduser('~/Library/Fonts'),
            ])
        else:
            dirs.extend([
                '/usr/share/fonts',
                '/usr/local/share/fonts',
                os.path.expanduser('~/.local/share/fonts'),
            ])

        self._system_font_dirs = [d for d in dirs if d and os.path.exists(d)]
        return self._system_font_dirs

    def _register_language_font_families(self) -> None:
        for config in language_orchestrator.get_all_configs():
            for definition in config.get_packaged_font_families():
                self._register_font_family(definition.name, definition.variants)

    def _register_font_family(self, family_name: str, variants: Dict[str, List[str]]) -> None:
        """Attempt to register font variants for a family and create style mappings."""
        registered_variants: Dict[str, str] = {}

        for style_key, filenames in variants.items():
            font_path = self._find_font_file(filenames)
            if not font_path:
                continue

            font_label = self._build_variant_name(family_name, style_key)
            # Avoid duplicate registration
            if font_label in self.registered_fonts:
                registered_variants[style_key] = font_label
                self.variant_to_family[font_label] = family_name
                continue

            if self.register_font(font_path, font_label):
                registered_variants[style_key] = font_label
                self.variant_to_family[font_label] = family_name
                print(f"[FontManager] Registered {family_name} ({style_key})")

        if not registered_variants:
            return

        existing = self.font_variants.get(family_name, {})
        existing.update(registered_variants)
        self.font_variants[family_name] = existing

        normal = existing.get('regular')
        bold = existing.get('bold')
        italic = existing.get('italic')
        bold_italic = existing.get('bold_italic')

        if normal:
            try:
                pdfmetrics.registerFontFamily(
                    family_name,
                    normal=normal,
                    bold=bold,
                    italic=italic,
                    boldItalic=bold_italic,
                )
            except Exception as exc:
                print(f"[FontManager] Failed to register font family {family_name}: {exc}")

        # Ensure ReportLab can resolve style mappings for the family
        if normal:
            addMapping(family_name, 0, 0, normal)
        if bold:
            addMapping(family_name, 1, 0, bold)
        if italic:
            addMapping(family_name, 0, 1, italic)
        if bold_italic:
            addMapping(family_name, 1, 1, bold_italic)

    def _build_variant_name(self, family_name: str, style_key: str) -> str:
        suffix_map = {
            'regular': 'Regular',
            'bold': 'Bold',
            'italic': 'Italic',
            'bold_italic': 'BoldItalic',
        }
        suffix = suffix_map.get(style_key, style_key.capitalize())
        return f"{family_name}-{suffix}"

    def _find_font_file(self, filenames: List[str]) -> Optional[str]:
        """Search for the first matching font file across known font directories."""
        for filename in filenames:
            if not filename:
                continue
            candidate = os.path.abspath(filename)
            if os.path.exists(candidate):
                return candidate

        search_dirs = self._get_system_font_dirs()
        for directory in search_dirs:
            for filename in filenames:
                candidate = os.path.join(directory, filename)
                if os.path.exists(candidate):
                    return candidate
            # Recursively search subdirectories when fonts live in nested folders
            for filename in filenames:
                pattern = os.path.join(directory, '**', filename)
                matches = glob.glob(pattern, recursive=True)
                if matches:
                    return matches[0]
        return None

    def _populate_language_font_inventories(self) -> None:
        for code, candidates in self._language_font_candidates.items():
            available: List[str] = []
            for candidate in candidates:
                if self._is_font_candidate_available(candidate):
                    available.append(candidate)

            if available:
                order = {name: index for index, name in enumerate(candidates)}

                def sort_key(name: str) -> Tuple[int, int, int]:
                    bold_missing = 1 if not self.has_style_variant(name, bold=True) else 0
                    italic_missing = 1 if not self.has_style_variant(name, italic=True) else 0
                    return (bold_missing, italic_missing, order.get(name, len(order)))

                available.sort(key=sort_key)

            fallback = self.language_fallbacks.get(code)
            if not available and fallback:
                available.append(fallback)

            self._language_font_inventory[code] = available

    def _is_font_candidate_available(self, candidate: str) -> bool:
        variants = self.font_variants.get(candidate)
        if variants and variants.get('regular'):
            return True
        return candidate in self.registered_fonts
    
    def register_font(self, font_path: str, font_name: str, subfont_index: Optional[int] = None) -> bool:
        """
        Register a TrueType font with ReportLab.
        
        Args:
            font_path: Path to the .ttf font file
            font_name: Name to register the font as
            subfont_index: Subfont index for TTC collections
            
        Returns:
            True if registration successful, False otherwise
        """
        try:
            if not os.path.exists(font_path):
                return False
            if font_name in self.registered_fonts:
                if font_name not in self.font_sources:
                    self.font_sources[font_name] = (font_path, subfont_index)
                return True
            
            # Register the font with ReportLab
            if subfont_index is not None:
                ttf_font = TTFont(font_name, font_path, subfontIndex=subfont_index)
            else:
                ttf_font = TTFont(font_name, font_path)
            pdfmetrics.registerFont(ttf_font)
            self.registered_fonts.add(font_name)
            self.font_sources[font_name] = (font_path, subfont_index)
            return True
        except Exception as e:
            print(f"Warning: Failed to register font {font_name} from {font_path}: {e}")
            return False

    def get_font_source(self, font_name: str) -> Optional[Tuple[str, Optional[int]]]:
        """Return the registered font file path and TTC index for a font if available."""
        entry = self.font_sources.get(font_name)
        if entry:
            path, index = entry
            if path:
                return path, index

        # Attempt using family variants when font_name refers to a family label
        variants = self.font_variants.get(font_name)
        if variants:
            preferred = variants.get('regular') or next(iter(variants.values()), None)
            if preferred:
                entry = self.font_sources.get(preferred)
                if entry and entry[0]:
                    return entry
            for variant_name in variants.values():
                entry = self.font_sources.get(variant_name)
                if entry and entry[0]:
                    return entry

        family_name = self.variant_to_family.get(font_name)
        if family_name and family_name != font_name:
            return self.get_font_source(family_name)

        return None
    
    def map_font(self, source_font: str, target_language: str = 'english') -> FontMapping:
        """
        Map a source font to a ReportLab-compatible font.
        
        Args:
            source_font: Original font name from source PDF
            target_language: Target language for translation (e.g., 'hindi', 'english')
            
        Returns:
            FontMapping with appropriate ReportLab font
        """
        # Check if we already have a mapping
        cache_key = f"{source_font}_{target_language}"
        if cache_key in self.font_mappings:
            return self.font_mappings[cache_key]
        
        # Determine initial candidate font
        if source_font in self.STANDARD_FONTS:
            reportlab_font = self.STANDARD_FONTS[source_font]
        else:
            reportlab_font = self._find_similar_font(source_font)

        # Check if font supports target language
        supports_language = self._check_language_support(reportlab_font, target_language)

        # If font doesn't support language, use fallback
        if not supports_language:
            reportlab_font = self._get_language_fallback(target_language, source_font)
            supports_language = True
            is_fallback = True
        else:
            is_fallback = False
        
        mapping = FontMapping(
            source_name=source_font,
            reportlab_name=reportlab_font,
            supports_target_language=supports_language,
            is_fallback=is_fallback
        )
        
        self.font_mappings[cache_key] = mapping
        return mapping
    
    def _find_similar_font(self, source_font: str) -> str:
        """
        Find a similar ReportLab font based on font name.
        
        Args:
            source_font: Original font name
            
        Returns:
            Name of similar ReportLab font
        """
        source_lower = source_font.lower()
        
        # Check for bold/italic variants
        is_bold = 'bold' in source_lower
        is_italic = 'italic' in source_lower or 'oblique' in source_lower
        
        # Determine font family
        if any(name in source_lower for name in ['helvetica', 'arial', 'verdana', 'calibri', 'sans']):
            base = 'Helvetica'
        elif any(name in source_lower for name in ['times', 'georgia', 'garamond', 'serif']):
            base = 'Times-Roman'
        elif any(name in source_lower for name in ['courier', 'consolas', 'monaco', 'mono']):
            base = 'Courier'
        else:
            # Default to Helvetica
            base = 'Helvetica'
        
        # Apply style variants
        if base == 'Helvetica':
            if is_bold and is_italic:
                return 'Helvetica-BoldOblique'
            elif is_bold:
                return 'Helvetica-Bold'
            elif is_italic:
                return 'Helvetica-Oblique'
            else:
                return 'Helvetica'
        elif base == 'Times-Roman':
            if is_bold and is_italic:
                return 'Times-BoldItalic'
            elif is_bold:
                return 'Times-Bold'
            elif is_italic:
                return 'Times-Italic'
            else:
                return 'Times-Roman'
        elif base == 'Courier':
            if is_bold and is_italic:
                return 'Courier-BoldOblique'
            elif is_bold:
                return 'Courier-Bold'
            elif is_italic:
                return 'Courier-Oblique'
            else:
                return 'Courier'
        
        return 'Helvetica'
    
    def _normalize_language(self, language: Optional[str]) -> str:
        if not language:
            return ''
        try:
            return language_orchestrator.normalize_code(language)
        except Exception:
            return language.lower()
    
    def _check_language_support(self, font_name: str, target_language: str) -> bool:
        """
        Check if a font supports the target language.
        
        For standard ReportLab fonts, we assume:
        - All standard fonts support English
        - Standard fonts have limited support for non-Latin scripts
        
        Args:
            font_name: ReportLab font name
            target_language: Target language
            
        Returns:
            True if font supports language, False otherwise
        """
        # Standard ReportLab fonts support Latin characters (English)
        normalized = self._normalize_language(target_language)

        if normalized in ['english', 'en']:
            return True
        
        candidates = self._language_font_candidates.get(normalized, [])
        if candidates:
            if any(candidate in font_name for candidate in candidates):
                return True
            if font_name in self.STANDARD_FONTS.values():
                return False
            return True
        
        # Default to True for other languages
        return True
    
    def _get_language_fallback(self, target_language: str, source_font: Optional[str] = None) -> str:
        """
        Get fallback font for a target language.
        
        Args:
            target_language: Target language
            
        Returns:
            Fallback font name
        """
        lang_key = self._normalize_language(target_language)
        if source_font:
            return self._assign_language_variant(lang_key, source_font)

        inventory = self._language_font_inventory.get(lang_key, [])
        if inventory:
            return inventory[0]

        return self.language_fallbacks.get(lang_key, self.language_fallbacks['default'])

    def _assign_language_variant(self, language_code: str, source_font: str) -> str:
        lang_key = language_code or 'default'
        variants = self._language_font_variants.setdefault(lang_key, {})
        if source_font in variants:
            return variants[source_font]

        inventory = self._language_font_inventory.get(lang_key, [])
        if inventory:
            index = self._language_variant_index.get(lang_key, 0) % len(inventory)
            fallback = inventory[index]
            self._language_variant_index[lang_key] = index + 1
        else:
            fallback = self.language_fallbacks.get(lang_key, self.language_fallbacks['default'])

        variants[source_font] = fallback
        return fallback
    
    def _resolve_family_variants(self, base_font: str) -> Tuple[Optional[str], Optional[Dict[str, str]]]:
        """Return the font family name and registered variants for a base font."""
        family_name = base_font
        variants = self.font_variants.get(family_name)

        if not variants and base_font in self.variant_to_family:
            family_name = self.variant_to_family[base_font]
            variants = self.font_variants.get(family_name)

        if variants:
            return family_name, variants

        return None, None

    def _find_style_fallback(
        self,
        target_language: str,
        bold: bool,
        italic: bool,
        exclude_family: Optional[str] = None
    ) -> Optional[str]:
        """Select a fallback font family that supports the requested style."""
        lang = self._normalize_language(target_language)

        inventory = self._language_font_inventory.get(lang, [])
        for candidate in inventory:
            if exclude_family and candidate == exclude_family:
                continue
            if self.has_style_variant(candidate, bold=bold, italic=italic):
                return candidate

        return None

    def has_style_variant(self, base_font: str, bold: bool = False, italic: bool = False) -> bool:
        """Return True if the requested style has a dedicated font variant."""
        if not bold and not italic:
            return True

        if base_font in self.STANDARD_FONTS or base_font in self.STANDARD_FONTS.values():
            return True

        family_name, variants = self._resolve_family_variants(base_font)
        if not variants:
            return False

        style_key = self._style_key(bold, italic)
        variant_name = variants.get(style_key)

        if not variant_name:
            return False

        if style_key != 'regular':
            regular_variant = variants.get('regular')
            if variant_name == regular_variant:
                return False

        return True

    def resolve_font(
        self,
        base_font: str,
        bold: bool = False,
        italic: bool = False,
        target_language: str = 'english'
    ) -> Tuple[str, bool]:
        """Return the concrete font name and whether the requested style is available."""
        style_supported = self.has_style_variant(base_font, bold, italic)
        font_name = self.get_font_with_style(base_font, bold, italic)

        if style_supported:
            return font_name, True

        base_family, _ = self._resolve_family_variants(base_font)
        fallback_family = self._find_style_fallback(
            target_language,
            bold,
            italic,
            exclude_family=base_family
        )

        if fallback_family:
            fallback_font = self.get_font_with_style(fallback_family, bold, italic)
            fallback_supported = self.has_style_variant(fallback_family, bold, italic)
            return fallback_font, fallback_supported

        return font_name, False

    def get_font_with_style(self, base_font: str, bold: bool = False, italic: bool = False) -> str:
        """
        Get font name with specific style applied.
        
        Args:
            base_font: Base font name (e.g., 'Helvetica')
            bold: Whether to apply bold style
            italic: Whether to apply italic style
            
        Returns:
            Font name with style applied
        """
        # Handle registered font families with variants first
        family_name = base_font
        variants = self.font_variants.get(family_name)
        if not variants and base_font in self.variant_to_family:
            family_name = self.variant_to_family[base_font]
            variants = self.font_variants.get(family_name)

        if variants:
            style_key = self._style_key(bold, italic)
            if style_key in variants:
                return variants[style_key]
            if variants.get('regular'):
                return variants['regular']

        # Handle Helvetica family
        if 'Helvetica' in base_font:
            if bold and italic:
                return 'Helvetica-BoldOblique'
            elif bold:
                return 'Helvetica-Bold'
            elif italic:
                return 'Helvetica-Oblique'
            else:
                return 'Helvetica'
        
        # Handle Times family
        elif 'Times' in base_font:
            if bold and italic:
                return 'Times-BoldItalic'
            elif bold:
                return 'Times-Bold'
            elif italic:
                return 'Times-Italic'
            else:
                return 'Times-Roman'
        
        # Handle Courier family
        elif 'Courier' in base_font:
            if bold and italic:
                return 'Courier-BoldOblique'
            elif bold:
                return 'Courier-Bold'
            elif italic:
                return 'Courier-Oblique'
            else:
                return 'Courier'
        
        # Default fallback
        return base_font

    @staticmethod
    def _style_key(bold: bool, italic: bool) -> str:
        if bold and italic:
            return 'bold_italic'
        if bold:
            return 'bold'
        if italic:
            return 'italic'
        return 'regular'
    
    def get_font_metrics(self, font_name: str, font_size: float) -> Dict[str, float]:
        """
        Get font metrics for text measurement.
        
        Args:
            font_name: Font name
            font_size: Font size in points
            
        Returns:
            Dictionary with font metrics (ascent, descent, height)
        """
        try:
            font = pdfmetrics.getFont(font_name)
            face = font.face
            
            # Get metrics in font units, then scale to font size
            ascent = (face.ascent / 1000.0) * font_size
            descent = (face.descent / 1000.0) * font_size
            height = ascent - descent  # descent is typically negative
            
            return {
                'ascent': ascent,
                'descent': descent,
                'height': height,
            }
        except Exception:
            # Return default metrics if font not found
            return {
                'ascent': font_size * 0.8,
                'descent': font_size * 0.2,
                'height': font_size,
            }
