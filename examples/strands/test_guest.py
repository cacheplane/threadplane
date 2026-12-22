import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from uuid import uuid4

from guest import init_guests, meeting_details, record_meeting


class Guest(unittest.TestCase):
    def test_replay_and_invalid_actions(self):
        thread, surface = str(uuid4()), str(uuid4())
        action = dict(
            name="requestApproval",
            surfaceId=surface,
            sourceComponentId="request",
            context={"guest": "Ada", "title": "Research", "time": "14:30"},
        )
        frame = dict(version="1.0", action=action)
        with tempfile.TemporaryDirectory() as temp:
            db = Path(temp) / "guests.db"
            with closing(sqlite3.connect(db)) as conn:
                init_guests(conn)
            for change in [
                {"surfaceId": str(uuid4())},
                {"name": "book"},
                {"sourceComponentId": "other"},
                *[
                    {"context": action["context"] | change}
                    for change in [
                        {"guest": " "},
                        {"guest": "x" * 81},
                        {"guest": False},
                        {"role": "admin"},
                        {"time": "25:00"},
                        {"time": "bad"},
                        {"title": ""},
                    ]
                ],
            ]:
                with self.assertRaises(ValueError):
                    meeting_details(surface, dict(frame, action=action | change))
            for invalid in [
                None,
                {},
                dict(frame, version="0.9"),
                dict(frame, action=[]),
            ]:
                with self.assertRaises(ValueError):
                    meeting_details(surface, invalid)
            proposal = meeting_details(surface, frame)
            self.assertEqual(proposal, dict(surfaceId=surface, **action["context"]))
            for bad in [
                None,
                {},
                dict(approved=True, surfaceId="wrong"),
                dict(approved=1, surfaceId=surface),
            ]:
                with self.assertRaises(ValueError):
                    record_meeting(db, thread, proposal, bad)
            decision = dict(approved=True, surfaceId=surface)
            receipt = record_meeting(db, thread, proposal, decision)
            self.assertEqual(receipt, dict(threadId=thread, **proposal, approved=True))
            self.assertEqual(record_meeting(db, thread, proposal, decision), receipt)
            with self.assertRaises(ValueError):
                record_meeting(db, thread, proposal, decision | {"approved": False})
            with self.assertRaises(ValueError):
                record_meeting(db, thread, proposal | {"title": "Other"}, decision)
