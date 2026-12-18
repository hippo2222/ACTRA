"""
Модуль для обработки толерантности к тексту при проверке ответов.

Поддерживает:
- Нормализацию букв "е" и "ё"
- Нормализацию раскладки клавиатуры (русский текст, набранный в английской раскладке)
- Нормализацию "ы" и "і" (для украинского/белорусского языка)
- Толерантность к опечаткам (расстояние Левенштейна)
- Толерантность к неправильным окончаниям (морфологический анализ)
"""

import re
import logging
import inspect
from collections import namedtuple
from typing import Dict, Any, Optional, Tuple
from functools import lru_cache

logger = logging.getLogger(__name__)

# Python 3.11+ удалил inspect.getargspec, который до сих пор требует pymorphy2.
# Восстанавливаем минимальную реализацию до импорта pymorphy2,
# чтобы морфологический движок мог инициализироваться.
if not hasattr(inspect, "getargspec"):
    from inspect import getfullargspec

    ArgSpec = namedtuple("ArgSpec", "args varargs keywords defaults")

    def _compat_getargspec(func):
        spec = getfullargspec(func)
        return ArgSpec(spec.args, spec.varargs, spec.varkw, spec.defaults)

    inspect.getargspec = _compat_getargspec  # type: ignore[attr-defined]

# Попытка импортировать внешние библиотеки с fallback
try:
    import Levenshtein
    LEVENSHTEIN_AVAILABLE = True
except ImportError:
    LEVENSHTEIN_AVAILABLE = False
    logger.warning("python-Levenshtein не найден, будет использован fallback на difflib")

try:
    from difflib import SequenceMatcher
    DIFFLIB_AVAILABLE = True
except ImportError:
    DIFFLIB_AVAILABLE = False
    logger.warning("difflib недоступен")

try:
    import pymorphy2
    MORPH_ANALYZER = pymorphy2.MorphAnalyzer()
    PYMORPHY2_AVAILABLE = True
except (ImportError, AttributeError, Exception) as e:
    PYMORPHY2_AVAILABLE = False
    MORPH_ANALYZER = None
    logger.warning(f"pymorphy2 недоступен ({e}), будет использован простой стемминг")


def normalize_text_with_yo(text: str) -> str:
    """
    Нормализует текст, заменяя "ё" на "е" для взаимозаменяемости.
    
    Args:
        text: Текст для нормализации
    
    Returns:
        Нормализованный текст
    """
    if not text:
        return ''
    return text.replace('ё', 'е').replace('Ё', 'Е')


def normalize_keyboard_layout(text: str) -> str:
    """
    Нормализует текст, исправляя неправильную раскладку клавиатуры.
    
    Преобразует русский текст, набранный в английской раскладке, обратно в русский.
    Например: "ghbdtn" -> "привет", "ntcn" -> "тест"
    
    Args:
        text: Текст для нормализации
    
    Returns:
        Нормализованный текст
    """
    if not text:
        return ''
    
    # Маппинг английской раскладки на русскую (QWERTY -> ЙЦУКЕН)
    eng_to_rus = {
        'q': 'й', 'w': 'ц', 'e': 'у', 'r': 'к', 't': 'е', 'y': 'н', 'u': 'г', 'i': 'ш', 'o': 'щ', 'p': 'з',
        '[': 'х', ']': 'ъ', 'a': 'ф', 's': 'ы', 'd': 'в', 'f': 'а', 'g': 'п', 'h': 'р', 'j': 'о', 'k': 'л',
        'l': 'д', ';': 'ж', "'": 'э', 'z': 'я', 'x': 'ч', 'c': 'с', 'v': 'м', 'b': 'и', 'n': 'т', 'm': 'ь',
        ',': 'б', '.': 'ю', '`': 'ё',
        # Заглавные
        'Q': 'Й', 'W': 'Ц', 'E': 'У', 'R': 'К', 'T': 'Е', 'Y': 'Н', 'U': 'Г', 'I': 'Ш', 'O': 'Щ', 'P': 'З',
        '{': 'Х', '}': 'Ъ', 'A': 'Ф', 'S': 'Ы', 'D': 'В', 'F': 'А', 'G': 'П', 'H': 'Р', 'J': 'О', 'K': 'Л',
        'L': 'Д', ':': 'Ж', '"': 'Э', 'Z': 'Я', 'X': 'Ч', 'C': 'С', 'V': 'М', 'B': 'И', 'N': 'Т', 'M': 'Ь',
        '<': 'Б', '>': 'Ю', '~': 'Ё'
    }
    
    # Подсчитываем количество потенциально неправильных символов
    eng_chars_count = sum(1 for c in text if c.isalpha() and c.lower() in eng_to_rus)
    total_alpha = sum(1 for c in text if c.isalpha())
    
    # Если больше 70% букв выглядят как английские в русской раскладке,
    # значит, это скорее всего русский текст, набранный в английской раскладке
    if total_alpha > 0 and eng_chars_count / total_alpha > 0.7:
        # Конвертируем английские буквы в русские
        converted = ''.join(eng_to_rus.get(c, c) for c in text)
        # Проверяем, выглядит ли результат как русский текст
        rus_chars_count = sum(1 for c in converted if c.isalpha() and ord('а') <= ord(c.lower()) <= ord('я'))
        if rus_chars_count / max(total_alpha, 1) > 0.5:
            # Больше 50% букв стали русскими - значит, это была конвертация
            return converted
    
    # Если не было конвертации, возвращаем исходный текст
    return text


def normalize_y_i(text: str) -> str:
    """
    Нормализует текст, заменяя "ы" на "і" для взаимозаменяемости.
    Это для украинского/белорусского языка, где "ы" и "і" могут быть синонимами.
    
    Args:
        text: Текст для нормализации
    
    Returns:
        Нормализованный текст (ы -> і)
    """
    if not text:
        return ''
    return text.replace('ы', 'і').replace('Ы', 'І')


def normalize_text(text: str, normalize_yo: bool = True, 
                  normalize_layout: bool = True, normalize_y_i: bool = True) -> str:
    """
    Комплексная нормализация текста.
    
    Применяет все виды нормализации в правильном порядке:
    1. Раскладка клавиатуры (если включена)
    2. ы/і (если включена)
    3. е/ё (если включена)
    
    Args:
        text: Текст для нормализации
        normalize_yo: Нормализовать е/ё
        normalize_layout: Нормализовать раскладку клавиатуры
        normalize_y_i: Нормализовать ы/і
    
    Returns:
        Нормализованный текст
    """
    if not text:
        return ''
    
    result = text
    
    # Порядок важен: сначала раскладка, потом остальное
    if normalize_layout:
        result = normalize_keyboard_layout(result)
    
    if normalize_y_i:  # Здесь normalize_y_i - это параметр (bool)
        # Используем globals() для доступа к функции, так как параметр перекрыл её имя
        result = globals()['normalize_y_i'](result)
    
    if normalize_yo:
        result = normalize_text_with_yo(result)
    
    return result


def calculate_levenshtein_distance(word1: str, word2: str) -> int:
    """
    Вычисляет расстояние Левенштейна между двумя словами.
    
    Использует python-Levenshtein если доступен, иначе fallback на difflib.
    
    Args:
        word1: Первое слово
        word2: Второе слово
    
    Returns:
        Расстояние Левенштейна (количество операций для преобразования)
    """
    if not word1 or not word2:
        return max(len(word1), len(word2))
    
    if LEVENSHTEIN_AVAILABLE:
        return Levenshtein.distance(word1, word2)
    elif DIFFLIB_AVAILABLE:
        # Используем SequenceMatcher как fallback
        # ratio возвращает значение от 0 до 1, где 1 - полное совпадение
        similarity = SequenceMatcher(None, word1, word2).ratio()
        # Приблизительно конвертируем в расстояние Левенштейна
        max_len = max(len(word1), len(word2))
        distance = int((1 - similarity) * max_len)
        return distance
    else:
        # Простой fallback: считаем количество разных символов
        # Это не точное расстояние Левенштейна, но лучше чем ничего
        if len(word1) != len(word2):
            return abs(len(word1) - len(word2))
        return sum(1 for a, b in zip(word1, word2) if a != b)


@lru_cache(maxsize=1000)
def get_word_stem(word: str, use_morphology: bool = True) -> str:
    """
    Получает основу слова (лемму) с использованием морфологического анализа.
    
    Использует pymorphy2 если доступен, иначе простой стемминг (отсекание окончания).
    
    Args:
        word: Слово для анализа
        use_morphology: Использовать ли морфологический анализ (если доступен)
    
    Returns:
        Основа слова (лемма)
    """
    if not word:
        return ''
    
    # Нормализуем для анализа
    word_lower = word.lower().strip()
    
    if use_morphology and PYMORPHY2_AVAILABLE and MORPH_ANALYZER:
        try:
            parsed = MORPH_ANALYZER.parse(word_lower)
            if parsed:
                # Берем первую (наиболее вероятную) интерпретацию
                lemma = parsed[0].normal_form
                return lemma
        except Exception as e:
            logger.debug(f"Ошибка морфологического анализа слова '{word}': {e}")
            # Fallback на простой стемминг
    
    # Простой стемминг: отсекаем последние 3 символа (настраиваемо)
    # Это fallback, если морфология недоступна
    if len(word_lower) > 3:
        return word_lower[:-3]
    return word_lower


def get_effective_max_typos(word: str, max_typos: int = 2) -> int:
    """
    Возвращает эффективный порог опечаток с учётом длины эталонного слова:
    - 1..3 символа (аббревиатуры и короткие термины вроде АТФ/АДФ, ДНК/РНК): 0 опечаток
    - 4..5 символов (например, Митоз/Мейоз): не более 1 опечатки
    - 6+ символов: полный настроенный лимит max_typos
    """
    try:
        limit = max(0, int(max_typos))
    except Exception:
        limit = 0
    if limit == 0:
        return 0

    word_len = len(str(word or "").strip())
    if word_len <= 3:
        return 0
    if word_len <= 5:
        return min(limit, 1)
    return limit


def check_word_with_typos(user_word: str, correct_word: str, max_typos: int = 2) -> bool:
    """
    Проверяет, совпадает ли слово пользователя с правильным словом с учетом опечаток.
    
    Args:
        user_word: Слово от пользователя
        correct_word: Правильное слово
        max_typos: Максимальное количество допустимых опечаток
    
    Returns:
        True, если слова совпадают с учетом толерантности к опечаткам
    """
    if not user_word or not correct_word:
        return user_word == correct_word
    
    # Нормализуем для сравнения
    user_normalized = normalize_text_with_yo(user_word.lower().strip())
    correct_normalized = normalize_text_with_yo(correct_word.lower().strip())
    
    # Точное совпадение
    if user_normalized == correct_normalized:
        return True

    effective_max_typos = get_effective_max_typos(correct_normalized, max_typos)
    if effective_max_typos <= 0:
        return False

    # Проверяем расстояние Левенштейна
    distance = calculate_levenshtein_distance(user_normalized, correct_normalized)
    return distance <= effective_max_typos


def check_word_with_endings(user_word: str, correct_word: str, 
                            use_morphology: bool = True,
                            stemming_chars: int = 3) -> bool:
    """
    Проверяет, совпадает ли слово пользователя с правильным словом с учетом окончаний.
    
    Сравнивает основы слов (леммы) через морфологический анализ или простой стемминг.
    
    Args:
        user_word: Слово от пользователя
        correct_word: Правильное слово
        use_morphology: Использовать ли морфологический анализ
        stemming_chars: Количество символов для отсекания при простом стемминге
    
    Returns:
        True, если основы слов совпадают
    """
    if not user_word or not correct_word:
        return user_word == correct_word
    
    # Получаем основы слов
    user_stem = get_word_stem(user_word, use_morphology)
    correct_stem = get_word_stem(correct_word, use_morphology)
    
    # Нормализуем комплексно (раскладка, ы/і, е/ё)
    user_stem = normalize_text(user_stem, normalize_yo=True, normalize_layout=True, normalize_y_i=True)
    correct_stem = normalize_text(correct_stem, normalize_yo=True, normalize_layout=True, normalize_y_i=True)
    
    return user_stem == correct_stem


def _single_word_matches_with_tolerance(
    user_word: str,
    keyword_word: str,
    config: Dict[str, Any],
) -> bool:
    """Проверяет совпадение одного слова с ключевым словом с учётом окончаний и опечаток."""
    if not user_word or not keyword_word:
        return False

    if user_word == keyword_word:
        return True

    is_cyrillic_target = any(
        'а' <= c.lower() <= 'я' or c.lower() in ('ё', 'і', 'ї', 'є', 'ў')
        for c in keyword_word
    )
    should_yo = bool(config.get('normalize_yo', True) and is_cyrillic_target)
    should_y_i = bool(config.get('normalize_y_i', True) and is_cyrillic_target)

    user_norm = normalize_text(
        user_word,
        normalize_yo=should_yo,
        normalize_layout=False,
        normalize_y_i=should_y_i,
    )
    kw_norm = normalize_text(
        keyword_word,
        normalize_yo=should_yo,
        normalize_layout=False,
        normalize_y_i=should_y_i,
    )
    if user_norm == kw_norm:
        return True

    # Важно: передаём в морфологию исходные слова ДО замены ы -> і,
    # иначе pymorphy2 не распознаёт русские слова с буквой "ы" (например, "псевдомембраны").
    if check_word_with_endings(
        user_word,
        keyword_word,
        use_morphology=config['ending_tolerance'].get('use_morphology', True),
        stemming_chars=config['ending_tolerance'].get('stemming_chars', 3),
    ):
        return True

    if config['typo_tolerance'].get('use_levenshtein', True):
        max_typos = config['typo_tolerance'].get('max_typos_per_word', 2)
        if check_word_with_typos(user_norm, kw_norm, max_typos):
            return True

    return False


def find_keyword_with_tolerance(user_text: str, keyword: str, 
                               config: Optional[Dict[str, Any]] = None) -> bool:
    """
    Ищет ключевое слово или многословную ключевую фразу в тексте пользователя
    с учетом всех толерантностей.
    
    Args:
        user_text: Текст от пользователя
        keyword: Ключевое слово или фраза для поиска
        config: Конфигурация толерантности:
            - typo_tolerance.max_typos_per_word: максимальное количество опечаток
            - typo_tolerance.use_levenshtein: использовать ли расстояние Левенштейна
            - ending_tolerance.use_morphology: использовать ли морфологический анализ
            - ending_tolerance.stemming_chars: количество символов для стемминга
            - normalize_yo: нормализовать ли е/ё
    
    Returns:
        True, если ключевое слово/фраза найдены с учетом толерантностей
    """
    if not user_text or not keyword:
        return False
    
    # Настройки по умолчанию
    default_config = {
        'typo_tolerance': {
            'max_typos_per_word': 2,
            'use_levenshtein': True
        },
        'ending_tolerance': {
            'use_morphology': True,
            'stemming_chars': 3
        },
        'normalize_yo': True,
        'normalize_layout': True,
        'normalize_y_i': True
    }
    
    if config:
        # Объединяем с настройками по умолчанию
        merged_config = {
            'typo_tolerance': dict(default_config['typo_tolerance']),
            'ending_tolerance': dict(default_config['ending_tolerance']),
            'normalize_yo': default_config['normalize_yo'],
            'normalize_layout': default_config['normalize_layout'],
            'normalize_y_i': default_config['normalize_y_i'],
        }
        if 'typo_tolerance' in config:
            merged_config['typo_tolerance'].update(config['typo_tolerance'])
        if 'ending_tolerance' in config:
            merged_config['ending_tolerance'].update(config['ending_tolerance'])
        if 'normalize_yo' in config:
            merged_config['normalize_yo'] = config['normalize_yo']
        if 'normalize_layout' in config:
            merged_config['normalize_layout'] = config['normalize_layout']
        if 'normalize_y_i' in config:
            merged_config['normalize_y_i'] = config['normalize_y_i']
        config = merged_config
    else:
        config = default_config
    
    # Нормализуем текст и ключевое слово с использованием комплексной нормализации
    user_text_normalized_base = user_text.lower().strip()
    keyword_normalized_base = keyword.lower().strip()
    word_pattern = r'\b\w+\b'

    def _matches(raw_user: str, raw_kw: str, use_layout: bool) -> bool:
        # Раскладку применяем только при необходимости; ы/і и е/ё применяются
        # внутри _single_word_matches_with_tolerance после морфологического разбора.
        is_cyrillic_kw = any(
            'а' <= c.lower() <= 'я' or c.lower() in ('ё', 'і', 'ї', 'є', 'ў')
            for c in raw_kw
        )
        user_src = normalize_keyboard_layout(raw_user) if (use_layout and is_cyrillic_kw) else raw_user
        kw_src = normalize_keyboard_layout(raw_kw) if (use_layout and is_cyrillic_kw) else raw_kw

        user_words = re.findall(word_pattern, user_src, re.UNICODE)
        keyword_words = re.findall(word_pattern, kw_src, re.UNICODE)
        if not user_words:
            return False

        # Многословная ключевая фраза: проверяем скользящим окном по подряд идущим словам
        if len(keyword_words) > 1:
            phrase_len = len(keyword_words)
            if len(user_words) < phrase_len:
                return False
            for i in range(len(user_words) - phrase_len + 1):
                if all(
                    _single_word_matches_with_tolerance(user_words[i + j], keyword_words[j], config)
                    for j in range(phrase_len)
                ):
                    return True
            return False

        target_word = keyword_words[0] if keyword_words else kw_src
        for user_word in user_words:
            if _single_word_matches_with_tolerance(user_word, target_word, config):
                return True
        return False

    if _matches(user_text_normalized_base, keyword_normalized_base, use_layout=False):
        return True
    if config.get('normalize_layout', True):
        return _matches(user_text_normalized_base, keyword_normalized_base, use_layout=True)
    return False


def extract_words_from_text(text: str) -> list:
    """
    Извлекает слова из текста с учетом границ слов.
    
    Args:
        text: Текст для обработки
    
    Returns:
        Список слов
    """
    if not text:
        return []
    
    word_pattern = r'\b\w+\b'
    words = re.findall(word_pattern, text, re.UNICODE)
    return words


def compare_words_with_tolerance_info(user_word: str, correct_word: str, 
                                     config: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, str]]:
    """
    Сравнивает два слова с учетом всех толерантностей и возвращает информацию о типе толерантности.
    
    Args:
        user_word: Слово от пользователя
        correct_word: Правильное слово
        config: Конфигурация толерантности
    
    Returns:
        None, если слова не совпадают
        dict с информацией о толерантности: {'type': 'typo'|'ending'|'both'|'exact', 'correct_answer': str, 'user_answer': str}
    """
    if not user_word or not correct_word:
        if user_word == correct_word:
            return {'type': 'exact', 'correct_answer': correct_word, 'user_answer': user_word}
        return None
    
    # Настройки по умолчанию
    default_config = {
        'typo_tolerance': {
            'max_typos_per_word': 2,
            'use_levenshtein': True
        },
        'ending_tolerance': {
            'use_morphology': True,
            'stemming_chars': 3
        },
        'normalize_yo': True,
        'normalize_layout': True,
        'normalize_y_i': True
    }
    
    if config:
        merged_config = {
            'typo_tolerance': dict(default_config['typo_tolerance']),
            'ending_tolerance': dict(default_config['ending_tolerance']),
            'normalize_yo': default_config['normalize_yo'],
            'normalize_layout': default_config['normalize_layout'],
            'normalize_y_i': default_config['normalize_y_i'],
        }
        if 'typo_tolerance' in config:
            merged_config['typo_tolerance'].update(config['typo_tolerance'])
        if 'ending_tolerance' in config:
            merged_config['ending_tolerance'].update(config['ending_tolerance'])
        if 'normalize_yo' in config:
            merged_config['normalize_yo'] = config['normalize_yo']
        if 'normalize_layout' in config:
            merged_config['normalize_layout'] = config['normalize_layout']
        if 'normalize_y_i' in config:
            merged_config['normalize_y_i'] = config['normalize_y_i']
        config = merged_config
    else:
        config = default_config
    
    # Нормализуем с использованием комплексной нормализации
    user_normalized = user_word.lower().strip()
    correct_normalized = correct_word.lower().strip()
    
    # 1. Быстрое точное совпадение (без каких-либо нормализаций раскладки/букв)
    if user_normalized == correct_normalized:
        return {
            'type': 'exact',
            'correct_answer': correct_word,
            'user_answer': user_word,
            'normalized_kinds': []
        }
    
    # Проверяем, содержит ли эталон кириллицу (для предотвращения ложной конвертации английского текста в кириллицу)
    is_cyrillic_target = any('а' <= c.lower() <= 'я' or c.lower() in ('ё', 'і', 'ї', 'є', 'ў') for c in correct_word)
    should_normalize_layout = bool(config.get('normalize_layout', True) and is_cyrillic_target)
    should_normalize_yo = bool(config.get('normalize_yo', True) and is_cyrillic_target)
    should_normalize_y_i = bool(config.get('normalize_y_i', True) and is_cyrillic_target)

    user_normalized_noyo = normalize_text(
        user_normalized,
        normalize_yo=should_normalize_yo,
        normalize_layout=should_normalize_layout,
        normalize_y_i=should_normalize_y_i
    )
    correct_normalized_noyo = normalize_text(
        correct_normalized,
        normalize_yo=should_normalize_yo,
        normalize_layout=should_normalize_layout,
        normalize_y_i=should_normalize_y_i
    )
    
    # Точное совпадение (после нормализации).
    # Важно: фиксируем, какие именно нормализации реально помогли сопоставить строки
    if user_normalized_noyo == correct_normalized_noyo:
        kinds = []
        try:
            if should_normalize_layout and normalize_keyboard_layout(user_normalized) == correct_normalized:
                kinds.append('layout')
            if should_normalize_y_i and globals()['normalize_y_i'](user_normalized) == globals()['normalize_y_i'](correct_normalized):
                kinds.append('y_i')
            if should_normalize_yo and normalize_text_with_yo(user_normalized) == normalize_text_with_yo(correct_normalized):
                kinds.append('yo')
        except Exception:
            kinds = []

        return {
            'type': 'exact',
            'correct_answer': correct_word,
            'user_answer': user_word,
            'normalized_kinds': kinds
        }
    
    # Проверяем с учетом окончаний (только если не точное совпадение)
    ending_match = False
    if check_word_with_endings(
        user_word, correct_word,
        use_morphology=config['ending_tolerance'].get('use_morphology', True),
        stemming_chars=config['ending_tolerance'].get('stemming_chars', 3)
    ):
        # Проверяем, что это не точное совпадение
        if user_normalized_noyo != correct_normalized_noyo:
            ending_match = True
    
    # Проверяем с учетом опечаток (только если не точное совпадение)
    typo_match = False
    if config['typo_tolerance'].get('use_levenshtein', True):
        max_typos = config['typo_tolerance'].get('max_typos_per_word', 2)
        if check_word_with_typos(user_normalized_noyo, correct_normalized_noyo, max_typos):
            # Проверяем, что это не точное совпадение
            if user_normalized_noyo != correct_normalized_noyo:
                typo_match = True
    
    # Определяем тип толерантности:
    # Если слово является валидной морфологической формой (совпали леммы),
    # это форма слова ('ending'), а не опечатка, даже если Левенштейн <= 2 (например, "вдохе" vs "вдох").
    if ending_match:
        return {'type': 'ending', 'correct_answer': correct_word, 'user_answer': user_word}
    elif typo_match:
        return {'type': 'typo', 'correct_answer': correct_word, 'user_answer': user_word}
    
    return None


def compare_words_with_tolerance(user_word: str, correct_word: str, 
                                config: Optional[Dict[str, Any]] = None) -> bool:
    """
    Сравнивает два слова с учетом всех толерантностей.
    
    Используется для проверки ответов в тестах уровня 2, где нужно
    сравнивать ответ пользователя с правильным ответом с учетом опечаток,
    окончаний и нормализации е/ё.
    
    Args:
        user_word: Слово от пользователя
        correct_word: Правильное слово
        config: Конфигурация толерантности
    
    Returns:
        True, если слова совпадают с учетом толерантностей
    """
    if not user_word or not correct_word:
        return user_word == correct_word
    
    # Настройки по умолчанию
    default_config = {
        'typo_tolerance': {
            'max_typos_per_word': 2,
            'use_levenshtein': True
        },
        'ending_tolerance': {
            'use_morphology': True,
            'stemming_chars': 3
        },
        'normalize_yo': True,
        'normalize_layout': True,
        'normalize_y_i': True
    }
    
    if config:
        merged_config = {
            'typo_tolerance': dict(default_config['typo_tolerance']),
            'ending_tolerance': dict(default_config['ending_tolerance']),
            'normalize_yo': default_config['normalize_yo'],
            'normalize_layout': default_config['normalize_layout'],
            'normalize_y_i': default_config['normalize_y_i'],
        }
        if 'typo_tolerance' in config:
            merged_config['typo_tolerance'].update(config['typo_tolerance'])
        if 'ending_tolerance' in config:
            merged_config['ending_tolerance'].update(config['ending_tolerance'])
        if 'normalize_yo' in config:
            merged_config['normalize_yo'] = config['normalize_yo']
        if 'normalize_layout' in config:
            merged_config['normalize_layout'] = config['normalize_layout']
        if 'normalize_y_i' in config:
            merged_config['normalize_y_i'] = config['normalize_y_i']
        config = merged_config
    else:
        config = default_config
    
    # Нормализуем с использованием комплексной нормализации
    user_normalized = user_word.lower().strip()
    correct_normalized = correct_word.lower().strip()
    
    # Быстрое точное совпадение
    if user_normalized == correct_normalized:
        return True

    is_cyrillic_target = any('а' <= c.lower() <= 'я' or c.lower() in ('ё', 'і', 'ї', 'є', 'ў') for c in correct_word)
    should_normalize_layout = bool(config.get('normalize_layout', True) and is_cyrillic_target)
    should_normalize_yo = bool(config.get('normalize_yo', True) and is_cyrillic_target)
    should_normalize_y_i = bool(config.get('normalize_y_i', True) and is_cyrillic_target)

    user_normalized = normalize_text(
        user_normalized,
        normalize_yo=should_normalize_yo,
        normalize_layout=should_normalize_layout,
        normalize_y_i=should_normalize_y_i
    )
    correct_normalized = normalize_text(
        correct_normalized,
        normalize_yo=should_normalize_yo,
        normalize_layout=should_normalize_layout,
        normalize_y_i=should_normalize_y_i
    )
    
    # Точное совпадение
    if user_normalized == correct_normalized:
        return True
    
    # Проверяем с учетом окончаний
    if check_word_with_endings(
        user_word, correct_word,
        use_morphology=config['ending_tolerance'].get('use_morphology', True),
        stemming_chars=config['ending_tolerance'].get('stemming_chars', 3)
    ):
        return True
    
    # Проверяем с учетом опечаток
    if config['typo_tolerance'].get('use_levenshtein', True):
        max_typos = config['typo_tolerance'].get('max_typos_per_word', 2)
        if check_word_with_typos(user_normalized, correct_normalized, max_typos):
            return True
    
    return False

