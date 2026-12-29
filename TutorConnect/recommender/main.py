"""Optional internal recommendation engine for LearnBridge."""

from __future__ import annotations

from collections import Counter
from typing import Annotated, Literal
import unicodedata

from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

MAX_CANDIDATES = 300
WEIGHTS = {
    "subject": 30.0,
    "grade": 15.0,
    "city": 10.0,
    "mode": 8.0,
    "budget": 10.0,
    "goal": 12.0,
    "availability": 10.0,
    "quality": 4.0,
    "experience": 1.0,
}
PositiveId = Annotated[int, Field(ge=1, le=2_147_483_647)]
Text120 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)]
Text250 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=250)]
Text500 = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


class Availability(BaseModel):
    day: int = Field(ge=2, le=8)
    slot: Literal["morning", "afternoon", "evening"]


class Criteria(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    subjectIds: list[PositiveId] = Field(default_factory=list, max_length=30)
    gradeId: int | None = Field(default=None, ge=0, le=2_147_483_647)
    city: Text120 = ""
    mode: Literal["", "online", "offline", "both"] = ""
    budget: float = Field(default=0, ge=0, le=100_000_000)
    goal: Text500 = ""
    availability: list[Availability] = Field(default_factory=list, max_length=21)


class Candidate(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    id: PositiveId
    name: Text120
    headline: Text250 = ""
    bio: Annotated[str, StringConstraints(max_length=4000)] = ""
    city: Text120
    mode: Literal["online", "offline", "both", ""]
    price: float = Field(ge=0, le=100_000_000)
    rating: float = Field(ge=0, le=5)
    reviews: int = Field(ge=0, le=100_000_000)
    experience: float = Field(ge=0, le=100)
    subjectIds: list[PositiveId] = Field(max_length=40)
    gradeIds: list[PositiveId] = Field(max_length=50)
    subjects: list[Text120] = Field(default_factory=list, max_length=40)
    goals: list[Text120] = Field(default_factory=list, max_length=12)
    availability: list[Availability] = Field(default_factory=list, max_length=21)


class RankRequest(BaseModel):
    criteria: Criteria
    candidates: list[Candidate] = Field(max_length=MAX_CANDIDATES)

    @model_validator(mode="after")
    def unique_ids(self) -> RankRequest:
        if any(count > 1 for count in Counter(t.id for t in self.candidates).values()):
            raise ValueError("candidate ids must be unique")
        return self


class Match(BaseModel):
    id: PositiveId
    score: int = Field(ge=0, le=100)
    reasons: list[str]


class RankResponse(BaseModel):
    items: list[Match]


def normalize(text: str) -> str:
    # Retain Vietnamese diacritics and normalize decomposed Unicode characters.
    normalized = unicodedata.normalize("NFC", text).casefold()
    return " ".join(normalized.split())


def text_similarity(goal: str, candidates: list[Candidate]) -> list[float]:
    goal = normalize(goal)
    if not goal or not any(ch.isalnum() for ch in goal):
        return [0.0] * len(candidates)
    documents = [
        normalize(
            " ".join((t.headline, " ".join(t.subjects), " ".join(t.goals), t.bio))
        )
        for t in candidates
    ]
    # Fit one vocabulary to the current candidate set and the query, not to user
    # histories. Character grams tolerate word endings and partial terms while
    # avoiding reliance on a Vietnamese word-segmentation dependency.
    try:
        matrix = TfidfVectorizer(
            analyzer="char_wb",
            ngram_range=(2, 4),
            max_features=12_000,
            sublinear_tf=True,
        ).fit_transform([goal, *documents])
    except ValueError:
        return [0.0] * len(candidates)
    return [float(v) for v in cosine_similarity(matrix[:1], matrix[1:])[0]]


def rank(criteria: Criteria, candidates: list[Candidate]) -> list[Match]:
    if not candidates:
        return []
    asked = set(criteria.subjectIds)
    wanted_slots = {(entry.day, entry.slot) for entry in criteria.availability}
    city = normalize(criteria.city)
    goal = normalize(criteria.goal)
    has_goal = any(ch.isalnum() for ch in goal)
    similarities = (
        text_similarity(goal, candidates) if has_goal else [0.0] * len(candidates)
    )
    result = []

    for tutor, goal_score in zip(candidates, similarities):
        features: dict[str, float] = {}
        reasons: list[str] = []

        if asked:
            overlap = len(asked.intersection(tutor.subjectIds))
            features["subject"] = overlap / len(asked)
            reasons.append(f"Dạy {overlap}/{len(asked)} môn bạn chọn")
        if criteria.gradeId:
            matched = criteria.gradeId in tutor.gradeIds
            features["grade"] = float(matched)
            reasons.append("Có dạy cấp lớp này" if matched else "Chưa khớp cấp lớp")
        if city:
            local = city == normalize(tutor.city)
            features["city"] = 1.0 if local else 0.0
            reasons.append("Cùng khu vực" if local else "Khác khu vực đã chọn")
        if criteria.mode:
            supported = criteria.mode == tutor.mode or tutor.mode == "both"
            features["mode"] = float(supported)
            reasons.append("Đúng hình thức học" if supported else "Chưa khớp hình thức")
        if criteria.budget > 0:
            if tutor.price <= 0:
                features["budget"] = 0.0
                reasons.append("Chưa có học phí để đối chiếu")
            elif tutor.price <= criteria.budget:
                features["budget"] = 1.0
                reasons.append("Trong ngân sách")
            else:
                features["budget"] = max(
                    0.0, 1.0 - (tutor.price / criteria.budget - 1.0) / 0.3
                )
                reasons.append("Cao hơn ngân sách")
        if wanted_slots:
            tutor_slots = {(entry.day, entry.slot) for entry in tutor.availability}
            overlap = len(wanted_slots.intersection(tutor_slots))
            features["availability"] = overlap / len(wanted_slots)
            reasons.append(f"Trùng {overlap}/{len(wanted_slots)} khung giờ mong muốn")
        if has_goal:
            features["goal"] = goal_score
            if goal_score >= 0.10:
                reasons.append("Từ ngữ trong hồ sơ có liên quan đến mục tiêu học")
            else:
                reasons.append("Hồ sơ có ít từ ngữ trùng với mục tiêu học")

        # Shrink sparse ratings towards an explicit 3.5/5 prior; a single
        # perfect rating does not outrank many similarly good ratings.
        adjusted_rating = (tutor.rating * tutor.reviews + 3.5 * 5) / (tutor.reviews + 5)
        features["quality"] = adjusted_rating / 5.0
        features["experience"] = min(tutor.experience / 10.0, 1.0)
        if not reasons:
            reasons.append("Xếp theo đánh giá đã hiệu chỉnh và kinh nghiệm")
        if tutor.reviews:
            reasons.append(f"Đánh giá {tutor.rating:g}/5 từ {tutor.reviews} lượt")
        if tutor.experience > 0:
            reasons.append(f"{tutor.experience:g} năm kinh nghiệm")

        numerator = sum(WEIGHTS[key] * value for key, value in features.items())
        denominator = sum(WEIGHTS[key] for key in features)
        score = max(0, min(100, round(numerator / denominator * 100)))
        result.append((score, numerator / denominator, tutor, reasons))

    result.sort(key=lambda row: (-row[0], -row[1], -row[2].reviews, row[2].id))
    return [
        Match(id=tutor.id, score=score, reasons=reasons)
        for score, _, tutor, reasons in result
    ]


app = FastAPI(title="LearnBridge Recommender", version="1.0.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "algorithm": "weighted-content-char-tfidf"}


@app.post("/rank", response_model=RankResponse)
def rank_endpoint(payload: RankRequest) -> RankResponse:
    return RankResponse(items=rank(payload.criteria, payload.candidates))
