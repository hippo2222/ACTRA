"""
Парсер для импорта заданий типа "Клик - Поиск ошибок в словах" (Click Words)
"""

import re
from typing import List, Dict, Any, Optional
from ..task_import_parser import TaskImportParser


class ClickWordsParser(TaskImportParser):
    """Парсер для заданий типа Click Words (поиск ошибок в словах)"""
    
    def __init__(self):
        super().__init__()
        self.marker = '@CLICK_WORDS'
        self.indices_pattern = re.compile(r'индексы?:\s*(.+)', re.IGNORECASE)
    
    def parse_text(self, text: str) -> List[Dict[str, Any]]:
        """
        Парсит текст с заданиями Click Words
        
        Формат:
        @CLICK_WORDS
        # Найдите ошибки в тексте (индексы: 3, 7, 12)
        Текст с ошибками где каждое слово считается отдельно
        
        Args:
            text: Текст для парсинга
            
        Returns:
            Список заданий в формате словарей
        """
        self.reset()
        tasks = []
        blocks = self.split_by_task_markers(text, [self.marker])
        
        for marker, content in blocks:
            if marker != self.marker:
                continue
            
            task = self._parse_single_task(content, len(tasks))
            if task:
                tasks.append(task)
        
        return tasks
    
    @staticmethod
    def _extract_reference_text_and_spans(raw_reference: str) -> tuple[str, List[Dict[str, int]]]:
        """Extract clean reference_text and optional [highlighted] reference_spans."""
        clean_chars: List[str] = []
        spans: List[Dict[str, int]] = []
        span_start: Optional[int] = None

        for ch in raw_reference:
            if ch == '[':
                if span_start is None:
                    span_start = len(clean_chars)
                continue
            if ch == ']':
                if span_start is not None:
                    span_end = len(clean_chars)
                    if span_end > span_start:
                        spans.append({'start': span_start, 'end': span_end})
                    span_start = None
                continue
            clean_chars.append(ch)

        return ''.join(clean_chars).strip(), spans

    def _parse_single_task(self, content: str, index: int) -> Optional[Dict[str, Any]]:
        """
        Парсит одно задание Click Words
        
        Args:
            content: Содержимое блока задания
            index: Индекс задания
            
        Returns:
            Словарь с данными задания или None при ошибке
        """
        lines = content.strip().split('\n')
        metadata = self.parse_metadata(lines)
        hash_header = None
        question_prompt = None
        error_indices = []
        text_content = None
        reference_lines: List[str] = []
        
        for line_num, line in enumerate(lines):
            line_stripped = line.strip()
            
            # Пропускаем пустые строки и комментарии
            if not line_stripped or line_stripped.startswith('//'):
                continue
            
            # Ищем строку с названием/инструкцией (начинается с #)
            if line_stripped.startswith('#'):
                if hash_header is None:
                    hash_header = line_stripped[1:].strip()
                    
                    # Извлекаем индексы из строки #, если заданы числовыми индексами
                    indices_match = self.indices_pattern.search(hash_header)
                    if indices_match:
                        indices_str = indices_match.group(1)
                        try:
                            error_indices = [
                                int(idx.strip()) 
                                for idx in indices_str.replace(',', ' ').split()
                                if idx.strip().isdigit()
                            ]
                        except ValueError:
                            self.errors.append(
                                f"Задание #{index + 1}: не удалось распарсить индексы ошибок"
                            )
                continue

            # Отдельная инструкция ученику (начинается с ?) — не должна попадать в текст задания
            if line_stripped.startswith('?'):
                if question_prompt is None:
                    question_prompt = line_stripped[1:].strip()
                    if not error_indices:
                        indices_match = self.indices_pattern.search(question_prompt)
                        if indices_match:
                            indices_str = indices_match.group(1)
                            try:
                                error_indices = [
                                    int(idx.strip())
                                    for idx in indices_str.replace(',', ' ').split()
                                    if idx.strip().isdigit()
                                ]
                            except ValueError:
                                self.errors.append(
                                    f"Задание #{index + 1}: не удалось распарсить индексы ошибок"
                                )
                continue

            # Референсный (правильный) текст: строка начинается с '='
            if line_stripped.startswith('='):
                ref_part = line_stripped[1:].strip()
                if ref_part:
                    reference_lines.append(ref_part)
                continue
            
            # Если это не заголовок/инструкция и не пустая строка, считаем это текстом задания
            if text_content is None:
                text_content = line_stripped
            else:
                text_content += ' ' + line_stripped
        
        prompt = question_prompt or hash_header
        explicit_title = metadata.get('title') or metadata.get('name') or (hash_header if question_prompt else None)

        # Валидация обязательных полей
        if not prompt:
            self.errors.append(f"Задание #{index + 1}: не найдена инструкция (должна начинаться с # или ?)")
            return None
        
        if not text_content:
            self.errors.append(f"Задание #{index + 1}: не найден текст с ошибками")
            return None
        
        # Очищаем префикс 'text:' или 'текст:', который выводит ИИ согласно промпту DSL
        text_content = re.sub(r'^(?:text|текст):\s*', '', text_content.strip(), flags=re.IGNORECASE)
        
        # Поддержка inline-маркировки [слово]/[фраза] как альтернативы числовым индексам
        if not error_indices and '[' in text_content:
            clean_words = []
            raw_words = text_content.split()
            inside_bracket = False
            bracket_balance = 0
            for raw_word in raw_words:
                open_count = raw_word.count('[')
                close_count = raw_word.count(']')
                if open_count:
                    inside_bracket = True
                    bracket_balance += open_count

                cleaned = raw_word.replace('[', '').replace(']', '')
                if cleaned:
                    if inside_bracket:
                        error_indices.append(len(clean_words))
                    clean_words.append(cleaned)

                if close_count:
                    bracket_balance -= close_count
                    if bracket_balance <= 0:
                        inside_bracket = False
                        bracket_balance = 0

            if bracket_balance != 0 or inside_bracket:
                self.warnings.append({
                    'index': index,
                    'severity': 'warning',
                    'code': 'unbalanced_brackets',
                    'message': 'В тексте обнаружена несбалансированная inline-разметка [ошибок]',
                    'line': None
                })

            if error_indices:
                seen = set()
                deduped = []
                for idx_val in error_indices:
                    if idx_val in seen:
                        continue
                    seen.add(idx_val)
                    deduped.append(idx_val)
                error_indices = deduped

            text_content = ' '.join(clean_words)

        if not error_indices:
            self.errors.append(f"Задание #{index + 1}: не указаны индексы ошибок (используйте 'индексы: 1, 3' в промпте или [слово] в тексте)")
            return None
        
        # Очищаем текст
        prompt = self.sanitize_text(prompt)
        text_content = self.sanitize_text(text_content)
        if explicit_title:
            explicit_title = self.sanitize_text(explicit_title)

        # Референсный текст (из строк `=` или метаданных `@ reference_text:`)
        raw_reference = ' '.join(reference_lines).strip()
        if not raw_reference and isinstance(metadata.get('reference_text'), str):
            raw_reference = metadata.get('reference_text', '').strip()
        reference_text = ''
        reference_spans: List[Dict[str, int]] = []
        if raw_reference:
            sanitized_ref = self.sanitize_text(raw_reference)
            reference_text, reference_spans = self._extract_reference_text_and_spans(sanitized_ref)
        
        # Создаем задание в формате Click с подтипом error_detection
        task_data: Dict[str, Any] = {
            'prompt': prompt,
            'subtype': 'error_detection',
            'mode': 'word_errors',
            'text': text_content,
            'error_indices': error_indices,
        }
        if reference_text:
            task_data['reference_text'] = reference_text
            if reference_spans:
                task_data['reference_spans'] = reference_spans
        if metadata:
            task_data['metadata'] = metadata

        task = {
            'type': 'click',
            'name': self.generate_task_name('text_errors', index, prompt, title=explicit_title or ''),
            'prompt': prompt,
            'data': task_data,
        }
        
        return task
    
    def _validate_single_task(self, task: Dict[str, Any], index: int) -> List[str]:
        """
        Валидирует одно задание Click Words
        
        Args:
            task: Задание для валидации
            index: Индекс задания
            
        Returns:
            Список ошибок
        """
        errors = []
        
        if 'data' not in task:
            errors.append(f"Задание #{index + 1}: отсутствуют данные")
            return errors
        
        data = task['data']
        text_content = data.get('text', '')
        error_indices = data.get('error_indices', [])
        
        # Проверка текста
        if not text_content:
            errors.append(f"Задание #{index + 1}: пустой текст")
            return errors
        
        if len(text_content) < 20:
            self.warnings.append({
                'index': index,
                'severity': 'warning',
                'code': 'text_too_short',
                'message': 'Текст очень короткий (рекомендуется минимум 80 символов)',
                'line': None
            })
        
        # Разбиваем текст на слова
        words = text_content.split()
        word_count = len(words)
        
        # Проверка индексов
        if not error_indices:
            errors.append(f"Задание #{index + 1}: не указаны индексы ошибок")
            return errors
        
        if len(error_indices) < 2:
            self.warnings.append({
                'index': index,
                'severity': 'warning',
                'code': 'too_few_errors',
                'message': 'Рекомендуется минимум 2-3 ошибки',
                'line': None
            })
        
        if len(error_indices) > 5:
            self.warnings.append({
                'index': index,
                'severity': 'warning',
                'code': 'too_many_errors',
                'message': 'Слишком много ошибок (рекомендуется не более 5)',
                'line': None
            })
        
        # Проверка, что индексы не выходят за границы текста
        for idx in error_indices:
            if idx < 0 or idx >= word_count:
                errors.append(
                    f"Задание #{index + 1}: индекс {idx} выходит за границы текста "
                    f"(всего слов: {word_count})"
                )
        
        # Проверка на дубликаты индексов
        if len(error_indices) != len(set(error_indices)):
            self.warnings.append({
                'index': index,
                'severity': 'warning',
                'code': 'duplicate_index',
                'message': 'Обнаружены дублирующиеся индексы ошибок',
                'line': None
            })
        
        return errors
