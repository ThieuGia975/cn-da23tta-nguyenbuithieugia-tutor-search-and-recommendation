import unittest

from httpx import ASGITransport, AsyncClient

from main import app, Candidate, Criteria, rank


def tutor(candidate_id, **kwargs):
    data = dict(
        id=candidate_id,
        name="Gia sư demo",
        city="Trà Vinh",
        mode="both",
        price=175_000,
        rating=4.7,
        reviews=12,
        experience=3,
        subjectIds=[1],
        gradeIds=[10],
        subjects=["Toán"],
    )
    return Candidate(**(data | kwargs))


class RankTests(unittest.TestCase):
    def test_structured_criteria_and_reasons(self):
        candidates = [
            tutor(1, price=250_000, subjectIds=[2], city="Cần Thơ", mode="offline"),
            tutor(2, price=170_000),
        ]
        filters = Criteria(
            subjectIds=[1, 1],
            gradeId=10,
            city="TRÀ VINH",
            mode="online",
            budget=200_000,
        )
        result = rank(filters, candidates)
        self.assertEqual([2, 1], [row.id for row in result])
        self.assertIn("Dạy 1/1 môn bạn chọn", result[0].reasons)
        self.assertIn("Trong ngân sách", result[0].reasons)
        self.assertIn("Cao hơn ngân sách", result[1].reasons)

    def test_objective_uses_vietnamese_profile_text_and_not_name(self):
        french = tutor(
            1,
            name="Luyện thi IELTS",
            subjects=["Tiếng Pháp"],
            bio="Hội thoại du lịch tại Pháp",
        )
        english = tutor(
            2,
            name="Minh",
            subjects=["Tiếng Anh"],
            bio="Luyện thi IELTS, tập trung IELTS Listening và Writing",
        )
        result = rank(Criteria(goal="Luyện thi IELTS Listening"), [french, english])
        self.assertEqual(result[0].id, 2)
        self.assertGreater(result[0].score, result[1].score)
        self.assertIn(
            "Từ ngữ trong hồ sơ có liên quan đến mục tiêu học", result[0].reasons
        )

    def test_no_goal_no_candidate_and_rating_adjustment(self):
        self.assertEqual([], rank(Criteria(goal="!"), []))
        result = rank(
            Criteria(),
            [tutor(1, rating=5, reviews=1), tutor(2, rating=4.8, reviews=100)],
        )
        self.assertEqual(2, result[0].id)
        self.assertTrue(all(0 <= row.score <= 100 for row in result))

    def test_availability_is_scored_when_supplied(self):
        wanted = {"day": 2, "slot": "morning"}
        result = rank(
            Criteria(availability=[wanted]), [tutor(1), tutor(2, availability=[wanted])]
        )
        self.assertEqual(2, result[0].id)
        self.assertIn("Trùng 1/1 khung giờ mong muốn", result[0].reasons)

    def test_equal_candidates_sort_by_id(self):
        result = rank(Criteria(), [tutor(93), tutor(21)])
        self.assertEqual([21, 93], [row.id for row in result])


class ApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_http_and_bounds(self):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            health = await client.get("/health")
            self.assertEqual(health.json()["status"], "ok")
            row = tutor(1).model_dump()
            response = await client.post(
                "/rank", json={"criteria": {}, "candidates": [row]}
            )
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["items"][0]["id"], 1)
            duplicate_id = await client.post(
                "/rank", json={"criteria": {}, "candidates": [row, row]}
            )
            self.assertEqual(duplicate_id.status_code, 422)
            invalid_budget = await client.post(
                "/rank", json={"criteria": {"budget": -1}, "candidates": []}
            )
            self.assertEqual(invalid_budget.status_code, 422)
            over_limit = await client.post(
                "/rank",
                json={
                    "criteria": {},
                    "candidates": [dict(row, id=i) for i in range(1, 302)],
                },
            )
            self.assertEqual(over_limit.status_code, 422)


if __name__ == "__main__":
    unittest.main()
