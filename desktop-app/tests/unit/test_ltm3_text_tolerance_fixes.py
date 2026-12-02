import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DESKTOP_APP = ROOT / "desktop-app"
for p in (str(ROOT), str(DESKTOP_APP)):
    if p not in sys.path:
        sys.path.insert(0, p)

from services.task_evaluator_service import TaskEvaluatorService
from task_system.types.image_labeling_task import ImageLabelingTaskEvaluator


def test_ltm3_testui_l2_auto_keywords_filters_stopwords():
    evaluator = TaskEvaluatorService()
    task_data = {
        "type": "test",
        "content": {
            "questions": [
                {
                    "question": "Как регулируется артериальное давление?",
                    "answers": [
                        {
                            "text": "Регуляция при помощи барорецепторов или хеморецепторов",
                            "correct": True,
                        },
                        {"text": "Только через скелетные мышцы", "correct": False},
                    ],
                    "correct": [0],
                }
            ]
        },
    }

    task_data["settings"] = {"difficulty": 2}

    # Ученик опустил служебные слова «при» и «или», но назвал все смысловые слова
    res = evaluator.evaluate_task(
        "test",
        {"text_answers": {"0": "регуляция помощи барорецепторов хеморецепторов"}},
        {},
        task_data=task_data,
    )
    assert res.success is True, f"Expected pass without stopwords, got: {res.details}"

    # Граничный случай: ответ состоит только из служебного слова — fallback не оставляет keywords пустым
    stopword_only_task = {
        "type": "test",
        "settings": {"difficulty": 2},
        "content": {
            "questions": [
                {
                    "question": "Частица отрицания?",
                    "answers": [{"text": "не", "correct": True}],
                    "correct": [0],
                }
            ]
        },
    }
    res_sw = evaluator.evaluate_task(
        "test",
        {"text_answers": {"0": "не"}},
        {},
        task_data=stopword_only_task,
    )
    assert res_sw.success is True


def test_ltm3_image_labeling_keyboard_layout_and_endings():
    ev = ImageLabelingTaskEvaluator()

    # 1. QWERTY -> ЙЦУКЕН: "сердце" -> "cthlwt", "аорта" -> "fjhnf"
    res_layout = ev.evaluate(
        {"answers": {"z1": "cthlwt", "z2": "fjhnf"}},
        {"zones": [{"id": "z1", "label": "Сердце"}, {"id": "z2", "label": "Аорта"}]},
    )
    assert res_layout["success"] is True, f"Layout normalization failed: {res_layout}"
    assert res_layout["score"] == 100.0

    # 2. Падежные окончания и перестановка слов (включая прилагательные на -ый/-ий/-ой в эталоне)
    res_endings = ev.evaluate(
        {"answers": {"z1": "печени", "z2": "кости большеберцовой", "z3": "шейного позвонка"}},
        {
            "zones": [
                {"id": "z1", "label": "Печень"},
                {"id": "z2", "label": "Большеберцовая кость"},
                {"id": "z3", "label": "Шейный позвонок"},
            ]
        },
    )
    assert res_endings["success"] is True, f"Morphology endings failed: {res_endings}"

    # 3. Защита коротких слов (<= 3 символов) от ложного совпадения
    res_short = ev.evaluate(
        {"answers": {"z1": "Кот"}},
        {"zones": [{"id": "z1", "label": "Рот"}]},
    )
    assert res_short["success"] is False


def test_ltm3_sequence_column_title_uses_named_text_tolerance():
    evaluator = TaskEvaluatorService()
    task_data = {
        "type": "sequence_assembly",
        "content": {
            "display_mode": "hierarchy",
            "levels": [
                {"level_id": "lvl_1", "label": "Круги кровообращения", "blocks": []},
            ],
            "nodes": [
                {
                    "node_id": "n1",
                    "level_id": "lvl_1",
                    "parent_id": None,
                    "column_title": "Лёгочный круг",
                    "blocks": ["b1"],
                },
                {
                    "node_id": "n2",
                    "level_id": "lvl_1",
                    "parent_id": None,
                    "column_title": "Большой круг",
                    "blocks": ["b2"],
                },
            ],
            "elements": [
                {"id": "b1", "text": "Правый желудочек"},
                {"id": "b2", "text": "Левый желудочек"},
            ],
        },
    }

    # Ученик вводит column_title с ё->е и опечаткой ("Легочный круги" / "Большой кругу")
    user_input = {
        "nodes": [
            {
                "node_id": "n1",
                "level_id": "lvl_1",
                "parent_id": None,
                "column_title": "Легочный круг",
                "blocks": ["b1"],
            },
            {
                "node_id": "n2",
                "level_id": "lvl_1",
                "parent_id": None,
                "column_title": "Большого круга",
                "blocks": ["b2"],
            },
        ]
    }

    # 1. Проверяем SequenceAssemblyTaskEvaluator (L1) и TaskEvaluatorService._compare_named_text
    from task_system.types.sequence_assembly_task import SequenceAssemblyTaskEvaluator
    seq_ev = SequenceAssemblyTaskEvaluator()
    l1_res = seq_ev.evaluate(user_input, task_data["content"])
    assert l1_res["success"] is True, f"Expected L1 column_title tolerance match, got: {l1_res}"
    assert l1_res["score"] == 100.0

    # 2. Проверяем _compare_named_text напрямую (используется в TaskEvaluatorService на L2/L3)
    assert evaluator._compare_named_text("Легочный круг", "Лёгочный круг") is not None
    assert evaluator._compare_named_text("Большого круга", "Большой круг") is not None
    assert evaluator._compare_named_text("Артериальная ситема", "Артериальная система") is not None
    assert evaluator._compare_named_text("Венозная система", "Артериальная система") is None
