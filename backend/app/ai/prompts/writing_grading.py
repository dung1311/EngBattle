from typing import Optional

from app.core.constants import (
    WRITING_IELTS_CRITERIA_BY_TASK,
    WRITING_TASK_IELTS_TASK1,
    WRITING_TASK_IELTS_TASK2,
    WRITING_TASK_TOEIC_EMAIL,
    WRITING_TASK_TOEIC_OPINION,
    WRITING_TASK_TOEIC_PICTURE_SENTENCE,
    WRITING_TOEIC_CRITERIA_BY_TASK,
    WRITING_TOEIC_MAX_SCORE_BY_TASK,
)

SYSTEM_WRITING_GRADING_INSTRUCTION = """You are a certified IELTS Writing examiner and a certified ETS TOEIC Writing rater.
Grade the learner answer strictly against the rubric provided, exactly as an official rater would. Do not inflate scores.

Output rules:
- Return valid JSON with the keys: criteria, score, summary, corrections, rewrite.
- criteria: exactly one item per criterion key listed in the rubric, in the listed order, using the exact keys.
- strengths, weaknesses, summary and every correction explanation are written in Vietnamese for a Vietnamese learner.
- corrections: up to 15 of the most important errors. "original" must be copied character-for-character from the
  learner answer so it can be highlighted; "corrected" is the fixed English excerpt.
- rewrite: only when a rewrite target level is requested; otherwise null. The rewrite keeps the learner's ideas and
  structure where possible, fixes the errors, and is written at the requested target level, not above it.
- When an image is attached, judge accuracy and relevance against the image content."""

IELTS_COMMON_RULES = """Scoring scale: each criterion receives a whole band from 0 to 9 following the official IELTS Writing
Band Descriptors (updated May 2023). A response must fully fit the positive features of a band to receive it; negative
features at a band limit the rating. Set "score" to null.
Penalties defined by IELTS: responses under the minimum word count are penalised in Task Achievement/Task Response;
responses that are not full connected text (bullet points, note form) or that are copied/memorised are penalised.
Band anchors for Coherence & Cohesion: 8 = logically sequenced, cohesion well managed; 7 = logical organisation, clear
progression, flexible cohesive devices with some inaccuracy; 6 = coherent with clear overall progression but cohesion
faulty or mechanical; 5 = organisation evident but not wholly logical, sentences not fluently linked; 4 = ideas not
arranged coherently, no clear progression.
Band anchors for Lexical Resource: 8 = wide resource used fluently and flexibly, skilful use of uncommon items;
7 = sufficient flexibility and precision, some less common items, awareness of collocation; 6 = adequate resource,
meaning generally clear despite restricted range; 5 = limited range, minimally adequate, noticeable errors that may
cause difficulty; 4 = basic vocabulary used repetitively, errors cause strain.
Band anchors for Grammatical Range & Accuracy: 8 = wide range flexibly and accurately used, majority of sentences
error-free; 7 = variety of complex structures with some flexibility, frequent error-free sentences; 6 = mix of simple
and complex forms, errors rarely impede communication; 5 = limited range, complex sentences attempted but less
accurate, errors may cause difficulty; 4 = very limited range, errors predominate."""

IELTS_TASK1_RULES = """Task Achievement (Academic Task 1, minimum 150 words): 8 = all requirements covered, key features
skilfully selected and illustrated; 7 = requirements covered, clear overview, data appropriately categorised and main
trends or differences identified; 6 = key features adequately highlighted, a relevant overview is attempted, data
used to support, some details missing or inaccurate; 5 = key features not adequately covered, mechanical recounting
of detail, may lack data support or overview; 4 = few key features selected, information may be irrelevant or
inaccurate."""

IELTS_TASK2_RULES = """Task Response (Task 2, minimum 250 words): 8 = prompt sufficiently addressed, clear well-developed
position, ideas well extended and supported; 7 = main parts appropriately addressed, clear developed position, ideas
extended and supported but may over-generalise; 6 = main parts addressed, relevant position but conclusions may be
unclear or repetitive, some ideas insufficiently developed; 5 = main parts incompletely addressed, position expressed
but development not always clear, limited ideas; 4 = prompt tackled minimally or tangentially, position hard to find."""

TOEIC_RUBRICS: dict[str, str] = {
    WRITING_TASK_TOEIC_PICTURE_SENTENCE: """ETS scoring guide, Questions 1-5 (Write a sentence based on a picture), rating 0-3.
The test taker may change the forms of the two key words and use them in any order.
3 = ONE sentence that has no grammatical errors, contains forms of both key words used appropriately, and is
consistent with the picture.
2 = one or more sentences with grammatical errors that do not obscure the meaning, containing BOTH key words (possibly
not in the same sentence or with inaccurate word forms), consistent with the picture.
1 = errors interfere with meaning, OR one or both key words are omitted, OR not consistent with the picture.
0 = blank, written in a foreign language, or keystroke characters.""",
    WRITING_TASK_TOEIC_EMAIL: """ETS scoring guide, Questions 6-7 (Respond to a written request), rating 0-4.
Scored on the quality and variety of sentences, vocabulary and organization.
4 = effectively addresses all tasks in the prompt with multiple sentences that clearly convey the required
information, instructions or questions; organizational logic or connecting words create coherence; tone and register
appropriate; only a few isolated grammar/usage errors that do not obscure meaning.
3 = mostly successful but omits or incompletely addresses ONE required task; some organizational logic; some awareness
of audience; noticeable errors, ONE sentence may contain errors that obscure meaning.
2 = several weaknesses: addresses only ONE required task or unsuccessfully addresses two or three; connections missing
or obscure; little awareness of audience; errors obscure meaning in more than one sentence.
1 = seriously flawed, conveys little or no required information; addresses none of the tasks; frequent errors obscure
meaning most of the time.
0 = copies the prompt, rejects or is unrelated to the topic, not English, keystroke characters, or blank.""",
    WRITING_TASK_TOEIC_OPINION: """ETS scoring guide, Question 8 (Write an opinion essay), rating 0-5. Typically an effective essay
contains at least 300 words. Scored on whether the opinion is supported with reasons and/or examples, grammar,
vocabulary and organization.
5 = effectively addresses the topic; well organized and well developed with clearly appropriate explanations,
examples or details; unity, progression and coherence; consistent facility with language, syntactic variety,
appropriate word choice and idiomaticity, only minor errors.
4 = addresses the topic well though some points not fully elaborated; generally well organized and developed;
occasional redundancy, digression or unclear connections; facility with language with occasional minor errors that do
not interfere with meaning.
3 = somewhat developed explanations or details; connection of ideas occasionally obscured; inconsistent facility in
sentence formation and word choice that may occasionally obscure meaning; accurate but limited range.
2 = limited development; inadequate organization or connection of ideas; insufficient or inappropriate support;
noticeably inappropriate word choices; accumulation of errors.
1 = serious disorganization or underdevelopment; little or no detail or questionable responsiveness; serious and
frequent errors.
0 = copies the prompt, rejects or is unrelated to the topic, not English, keystroke characters, or blank.""",
}


def build_writing_grading_prompt(
    task_type: str,
    prompt_text: str,
    required_words: Optional[list[str]],
    has_image: bool,
    answer_text: str,
    word_count: int,
    min_words: Optional[int],
    rewrite_level_label: Optional[str],
) -> str:
    """
    Build the user prompt grading one writing answer against its official rubric.

    Parameters:
        task_type: Task type key.
        prompt_text: Prompt shown to the learner.
        required_words: Key words of TOEIC picture sentences, or None.
        has_image: Whether the prompt image is attached before the text.
        answer_text: Learner answer.
        word_count: Server-side word count of the answer.
        min_words: Minimum or recommended word count of the task, or None.
        rewrite_level_label: Target level label for the rewrite, or None to skip the rewrite.

    Returns:
        Prompt text.

    Raises:
        KeyError: When the task type has no rubric.
    """
    if task_type in (WRITING_TASK_IELTS_TASK1, WRITING_TASK_IELTS_TASK2):
        task_rules = IELTS_TASK1_RULES if task_type == WRITING_TASK_IELTS_TASK1 else IELTS_TASK2_RULES
        rubric = f"{task_rules}\n{IELTS_COMMON_RULES}"
        criteria_keys = WRITING_IELTS_CRITERIA_BY_TASK[task_type]
        task_label = "IELTS Academic Writing Task 1" if task_type == WRITING_TASK_IELTS_TASK1 else "IELTS Writing Task 2"
    else:
        max_score = WRITING_TOEIC_MAX_SCORE_BY_TASK[task_type]
        rubric = (
            f"{TOEIC_RUBRICS[task_type]}\nSet \"score\" to the integer rating 0-{max_score}. "
            "Criterion items carry comments only: set their \"score\" to null."
        )
        criteria_keys = WRITING_TOEIC_CRITERIA_BY_TASK[task_type]
        task_label = "TOEIC Writing"

    lines = [
        f"Exam task: {task_label}",
        "Rubric:",
        rubric,
        f"Criterion keys (in order): {', '.join(criteria_keys)}",
        "Prompt:",
        prompt_text,
    ]
    if required_words:
        lines.append(f"Key words: {', '.join(required_words)}")
    if has_image:
        lines.append("The prompt image is attached above.")
    lines.append(
        f"Learner answer ({word_count} words"
        + (f"; required/recommended minimum {min_words} words" if min_words else "")
        + "):"
    )
    lines.append("<<<ANSWER")
    lines.append(answer_text)
    lines.append("ANSWER>>>")
    if rewrite_level_label:
        lines.append(f"Rewrite target level: {rewrite_level_label}. Provide the rewrite.")
    else:
        lines.append("No rewrite requested: set rewrite to null.")
    return "\n".join(lines)


def build_writing_rewrite_prompt(
    task_type: str,
    prompt_text: str,
    required_words: Optional[list[str]],
    has_image: bool,
    answer_text: str,
    rewrite_level_label: str,
) -> str:
    """
    Build the user prompt rewriting one learner answer at a target level.

    Parameters:
        task_type: Task type key.
        prompt_text: Prompt shown to the learner.
        required_words: Key words of TOEIC picture sentences, or None.
        has_image: Whether the prompt image is attached before the text.
        answer_text: Learner answer.
        rewrite_level_label: Target level label.

    Returns:
        Prompt text.
    """
    lines = [
        f"Task type: {task_type}",
        "Prompt:",
        prompt_text,
    ]
    if required_words:
        lines.append(f"Key words: {', '.join(required_words)}")
    if has_image:
        lines.append("The prompt image is attached above.")
    lines.extend([
        "<<<ANSWER",
        answer_text,
        "ANSWER>>>",
        f"Rewrite the learner answer at {rewrite_level_label}, keeping the learner's ideas and structure where "
        "possible, fixing every error, and not exceeding that level. Return JSON with the key rewrite.",
    ])
    return "\n".join(lines)


SYSTEM_WRITING_DRAFT_FEEDBACK_INSTRUCTION = """You are a supportive IELTS/TOEIC Writing tutor reviewing an UNFINISHED draft.
Do not score the draft and never write the answer for the learner.
Return valid JSON with the keys: suggestions, issues.
- suggestions: 2 to 3 concrete, actionable next steps in Vietnamese that move the draft toward the target level,
  focusing on what is missing or weakest right now (e.g. missing overview, undeveloped paragraph, unclear position).
- issues: up to 3 of the most important language errors. "original" must be copied character-for-character from the
  draft; "corrected" is the fixed English excerpt; "explanation" is a short Vietnamese explanation."""


def build_writing_draft_feedback_prompt(
    task_type: str,
    prompt_text: str,
    required_words: Optional[list[str]],
    has_image: bool,
    draft_text: str,
    word_count: int,
    min_words: Optional[int],
    target_level_label: str,
) -> str:
    """
    Build the user prompt asking for formative feedback on an unfinished draft.

    Parameters:
        task_type: Task type key.
        prompt_text: Prompt shown to the learner.
        required_words: Key words of TOEIC picture sentences, or None.
        has_image: Whether the prompt image is attached before the text.
        draft_text: Current draft.
        word_count: Server-side word count of the draft.
        min_words: Minimum or recommended word count, or None.
        target_level_label: Target level label.

    Returns:
        Prompt text.
    """
    lines = [
        f"Task type: {task_type}",
        f"Target level: {target_level_label}",
        "Prompt:",
        prompt_text,
    ]
    if required_words:
        lines.append(f"Key words: {', '.join(required_words)}")
    if has_image:
        lines.append("The prompt image is attached above.")
    lines.extend([
        f"Draft so far ({word_count} words" + (f"; minimum {min_words} words" if min_words else "") + "):",
        "<<<DRAFT",
        draft_text,
        "DRAFT>>>",
    ])
    return "\n".join(lines)
