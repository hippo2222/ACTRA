"""
Тесты для типа задания "Открытый ответ"
"""

import sys
import os

# Добавляем корневую папку проекта в путь
project_root = os.path.join(os.path.dirname(__file__), '..')
sys.path.insert(0, project_root)

from task_system.types.open_answer_task_type import OpenAnswerTaskType, OpenAnswerTaskEvaluator


def test_open_answer_type_creation():
    """Тест создания типа задания"""
    task_type = OpenAnswerTaskType()
    
    assert task_type.task_id == "open_answer"
    assert task_type.name == "Открытый ответ"
    assert task_type.description == "Вопрос с текстовым ответом по изображению"
    assert task_type.evaluator is not None
    assert task_type.ui is not None
    
    print("✅ Тест создания типа пройден")


def test_open_answer_default_settings():
    """Тест настроек по умолчанию"""
    task_type = OpenAnswerTaskType()
    settings = task_type.get_default_settings()
    
    assert 'max_length' in settings
    assert settings['max_length'] == 500
    assert 'show_hint' in settings
    assert 'allow_markers' in settings
    
    print("✅ Тест настроек по умолчанию пройден")


def test_open_answer_validation():
    """Тест валидации данных задания"""
    task_type = OpenAnswerTaskType()
    
    # Валидные данные
    valid_data = {
        'question': 'Опишите, что вы видите на снимке',
        'image': 'test.png',
        'reference_answer': 'Эталонный ответ'
    }
    assert task_type.validate_task_data(valid_data) == True
    
    # Невалидные данные - нет вопроса
    invalid_data_1 = {
        'image': 'test.png',
        'reference_answer': 'Ответ'
    }
    assert task_type.validate_task_data(invalid_data_1) == False
    
    # Валидные данные - нет изображения (image теперь опциональное поле)
    valid_data_no_image = {
        'question': 'Опишите процесс выполнения операции',
        'reference_answer': 'Ответ'
    }
    assert task_type.validate_task_data(valid_data_no_image) == True
    
    # Невалидные данные - слишком короткий вопрос
    invalid_data_3 = {
        'question': 'Что?',
        'image': 'test.png'
    }
    assert task_type.validate_task_data(invalid_data_3) == False
    
    print("✅ Тест валидации пройден")


def test_open_answer_evaluator():
    """Тест оценщика"""
    evaluator = OpenAnswerTaskEvaluator()
    
    # Пустой ответ
    result = evaluator.evaluate(
        {'answer': ''},
        {'max_length': 500}
    )
    assert result['success'] == False
    assert result['message'] == "Ответ не может быть пустым"
    
    # Слишком длинный ответ
    result = evaluator.evaluate(
        {'answer': 'a' * 600},
        {'max_length': 500}
    )
    assert result['success'] == False
    assert 'слишком длинный' in result['message']
    
    # Нормальный ответ
    result = evaluator.evaluate(
        {'answer': 'Это правильный ответ'},
        {'max_length': 500}
    )
    assert result['success'] == True
    assert result['message'] == "Ответ принят"
    
    print("✅ Тест оценщика пройден")


def test_open_answer_ui_settings():
    """Тест настроек UI"""
    task_type = OpenAnswerTaskType()
    ui_elements = task_type.ui.get_ui_elements()
    
    assert ui_elements['show_brush'] == False
    assert ui_elements['show_compare'] == False
    assert ui_elements['show_reset'] == True
    assert ui_elements['handle_click'] == True
    assert ui_elements['handle_draw'] == False
    
    print("✅ Тест настроек UI пройден")


def test_open_answer_available_tools():
    """Тест доступных инструментов"""
    task_type = OpenAnswerTaskType()
    tools = task_type.get_available_tools()
    
    assert 'point' in tools
    assert 'arrow' in tools
    
    print("✅ Тест доступных инструментов пройден")


def test_russian_y_morphology_in_open_answer():
    """Слова с буквой 'ы' (мн. ч.) должны лемматизироваться до нормализации ы -> і."""
    desktop_app_dir = os.path.join(project_root, 'desktop-app')
    if desktop_app_dir not in sys.path:
        sys.path.insert(0, desktop_app_dir)
    from services.task_evaluator_service import TaskEvaluatorService
    from services.text_tolerance import find_keyword_with_tolerance, compare_words_with_tolerance_info

    ev = TaskEvaluatorService()
    for user_word, kw in [
        ('псевдомембранами', 'псевдомембраны'),
        ('лимфоузлами', 'лимфоузлы'),
        ('сосудами', 'сосуды'),
        ('симптомі', 'симптомы'),
    ]:
        assert find_keyword_with_tolerance(user_word, kw) is True
        res = ev.evaluate_open_answer_task(
            {'answer': user_word},
            {'keywords': [kw], 'reference_answer': kw},
        )
        assert res.success is True, f"Failed for {user_word} vs {kw}: {res.details}"

    info = compare_words_with_tolerance_info('вдохе', 'вдох')
    assert info is not None and info['type'] == 'ending'


def test_partial_open_answer_requests_judgement_and_hides_accepted_tolerance():
    """При частичном совпадении с эталоном: без 'Ответ засчитан...' и с requires_user_judgement=True."""
    desktop_app_dir = os.path.join(project_root, 'desktop-app')
    if desktop_app_dir not in sys.path:
        sys.path.insert(0, desktop_app_dir)
    from services.task_evaluator_service import TaskEvaluatorService

    ev = TaskEvaluatorService()
    res = ev.evaluate_open_answer_task(
        {'answer': 'сделать повторный рентген с разогнутой шеей и на вдохе'},
        {
            'keywords': ['вдох', 'разгибание'],
            'reference_answer': 'Повторить боковой снимок на вдохе с разгибанием шеи.',
        },
    )
    assert res.success is False
    assert res.details.get('tolerance_explanation') == ''
    assert res.details.get('requires_user_judgement') is True
    assert res.details.get('pending_user_judgement') is True
    assert 'разгибание' in (res.details.get('missing_keywords') or [])


def test_sequence_matters_supports_inflected_words():
    """sequence_matters=True учитывает порядок по спанам, включая падежные формы."""
    desktop_app_dir = os.path.join(project_root, 'desktop-app')
    if desktop_app_dir not in sys.path:
        sys.path.insert(0, desktop_app_dir)
    from services.task_evaluator_service import TaskEvaluatorService

    ev = TaskEvaluatorService()
    res = ev.evaluate_open_answer_task(
        {'answer': 'сначала псевдомембранами, затем на вдохе'},
        {'keywords': ['псевдомембраны', 'вдох'], 'sequence_matters': True},
    )
    assert res.success is True


def test_open_answer_length_heuristic_and_garbage_filter():
    """Близкий по длине синоним без совпадения ключей предлагает самооценку; мусор и обрубки — нет."""
    desktop_app_dir = os.path.join(project_root, 'desktop-app')
    if desktop_app_dir not in sys.path:
        sys.path.insert(0, desktop_app_dir)
    from services.task_evaluator_service import TaskEvaluatorService

    ev = TaskEvaluatorService()
    ak = {
        'keywords': ['просветлённое', 'многокистозное'],
        'reference_answer': 'Крупное просветлённое многокистозное образование',
    }

    # Синоним сопоставимой длины (0 совпавших ключей) -> предлагаем самооценку
    res_syn = ev.evaluate_open_answer_task({'answer': 'Крупное поликистозное образование'}, ak)
    assert res_syn.success is False
    assert res_syn.details.get('requires_user_judgement') is True

    # Мусор / отказ / слишком короткий ответ -> без самооценки
    for garbage in ('не знаю', 'хз', 'аааааааааа', 'да', 'газ', ''):
        res_bad = ev.evaluate_open_answer_task({'answer': garbage}, ak)
        assert res_bad.success is False
        assert not res_bad.details.get('requires_user_judgement'), f'Expected no judgement for {garbage!r}'


def test_sequential_step_and_multi_question_overrides():
    """Пошаговая проверка возвращает requires_user_judgement, а question_overrides учитываются в батче."""
    desktop_app_dir = os.path.join(project_root, 'desktop-app')
    if desktop_app_dir not in sys.path:
        sys.path.insert(0, desktop_app_dir)
    from services.task_evaluator_service import TaskEvaluatorService

    ev = TaskEvaluatorService()
    ak = {
        'display_mode': 'sequential',
        'questions': [
            {
                'id': 'q_1',
                'question': 'Опишите образование',
                'keywords': ['просветлённое', 'многокистозное'],
                'reference_answer': 'Крупное просветлённое многокистозное образование',
            },
            {
                'id': 'q_2',
                'question': 'Признак в животе',
                'keywords': ['нормальное', 'газонаполнение'],
                'reference_answer': 'Нормальное газонаполнение кишечника в животе.',
            },
        ],
    }

    # 1) Пошаговая проверка шага 1
    step_res = ev.evaluate_open_answer_task(
        {'question_id': 'q_1', 'question_index': 0, 'answer': 'Крупное поликистозное образование'},
        ak,
    )
    assert step_res.success is False
    assert step_res.details.get('requires_user_judgement') is True

    # 2) Финальный батч с question_overrides: q_1 принят пользователем, q_2 отклонён
    batch_res = ev.evaluate_open_answer_task(
        {
            'answers': {
                'q_1': 'Крупное поликистозное образование',
                'q_2': 'Нормальное количество газа в брюшной полости',
            },
            'question_overrides': {'q_1': 'accept', 'q_2': 'reject'},
        },
        ak,
    )
    assert batch_res.success is False
    assert batch_res.details['questions']['q_1']['success'] is True
    assert batch_res.details['questions']['q_2']['success'] is False
    assert batch_res.details['failed_question_ids'] == ['q_2']
    assert not batch_res.details.get('requires_user_judgement')

    # 3) Если оба приняты пользователем -> всё задание успешно
    batch_ok = ev.evaluate_open_answer_task(
        {
            'answers': {
                'q_1': 'Крупное поликистозное образование',
                'q_2': 'Нормальное количество газа в брюшной полости',
            },
            'question_overrides': {'q_1': 'accept', 'q_2': 'accept'},
        },
        ak,
    )
    assert batch_ok.success is True
    assert batch_ok.details['failed_subtests'] == []


def run_all_tests():
    """Запускает все тесты"""
    print("\n" + "="*60)
    print("Тестирование типа задания 'Открытый ответ'")
    print("="*60 + "\n")
    
    test_open_answer_type_creation()
    test_open_answer_default_settings()
    test_open_answer_validation()
    test_open_answer_evaluator()
    test_open_answer_ui_settings()
    test_open_answer_available_tools()
    
    print("\n" + "="*60)
    print("✅ Все тесты пройдены успешно!")
    print("="*60 + "\n")


if __name__ == '__main__':
    run_all_tests()
