import re


def analyze_court_transcript(transcript_text: str) -> dict:
    sentences = [
        s.strip() for s in re.split(r"(?<=[.!?])\s+", transcript_text) if s.strip()
    ]

    section_pattern = r"\b(?:Section|Sec\.|Article|Art\.|Order|Rule)\s+\d+[A-Za-z0-9\(\)\-\s]*(?:of\s+(?:BNS|BNSS|BSA|IPC|CrPC|CPC|Constitution|Evidence Act|NI Act))?"
    cited_sections = list(
        dict.fromkeys(re.findall(section_pattern, transcript_text, re.IGNORECASE))
    )
    if not cited_sections:
        cited_sections = ["Section 151 CPC", "Relevant Procedural Provisions"]

    petitioner_args, respondent_args, judge_obs = [], [], []

    for s in sentences:
        low = s.lower()
        if any(
            k in low
            for k in [
                "petitioner",
                "prosecution",
                "plaintiff",
                "applicant",
                "complainant",
                "submitted that",
            ]
        ):
            petitioner_args.append(s)
        elif any(
            k in low
            for k in [
                "respondent",
                "defense",
                "defence",
                "defendant",
                "accused",
                "opposed",
                "objected",
            ]
        ):
            respondent_args.append(s)
        elif any(
            k in low
            for k in [
                "court",
                "bench",
                "hon'ble",
                "directed",
                "ordered",
                "adjourned",
                "listed",
                "perused",
            ]
        ):
            judge_obs.append(s)

    if not petitioner_args and sentences:
        petitioner_args = sentences[: max(1, len(sentences) // 3)]
    if not respondent_args and len(sentences) > 1:
        respondent_args = sentences[
            len(sentences) // 3 : max(2, (2 * len(sentences)) // 3)
        ]
    if not judge_obs:
        judge_obs = ["Heard learned counsel for both parties and perused the record."]

    summary = (
        " ".join(sentences[:2])
        if sentences
        else "Courtroom hearing recorded and transcribed."
    )

    draft_order = (
        f"ORDER SHEET\n"
        f"Present: Learned Counsel for the Petitioner and Learned Counsel for the Respondent.\n"
        f"1. Heard submissions from both sides regarding {', '.join(cited_sections[:2])}.\n"
        f"2. {judge_obs[0]}\n"
        f"3. Matter is adjourned for further hearing/compliance. Put up on the next date fixed."
    )

    return {
        "case_summary": summary,
        "petitioner_arguments": petitioner_args[:4],
        "respondent_arguments": respondent_args[:4],
        "cited_sections": cited_sections[:6],
        "judge_observations": judge_obs[:3],
        "draft_order": draft_order,
    }