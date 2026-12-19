"""Provider contract tests isolated from campus data and external networks."""
import io
import json
import os
import secrets
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from flask import Flask, jsonify, request
import extra


class ProviderTests(unittest.TestCase):
    def setUp(self):
        app = Flask(__name__)
        extra.register(app, lambda role: lambda fn: fn, None, None,
                       lambda msg, code=400: (jsonify(error=msg), code),
                       lambda: request.json)
        self.client = app.test_client()
        self.key = secrets.token_urlsafe()
        env = patch.dict(os.environ, {"GROQ_API_KEY": self.key}, clear=True)
        env.start()
        self.addCleanup(env.stop)
        provider = patch("urllib.request.urlopen")
        self.send = provider.start()
        self.addCleanup(provider.stop)

    def ask(self, question="What is a variable?"):
        return self.client.post("/api/ai", json={"question": question})

    def test_groq(self):
        self.send.return_value = io.BytesIO(b'{"choices":[{"message":{"content":"Example"}}]}')
        self.assertEqual(self.ask().json, {"answer": "Example"})
        req = self.send.call_args.args[0]
        self.assertEqual(req.host, "api.groq.com")
        self.assertEqual(req.get_header("Authorization"), "Bearer " + self.key)
        self.assertEqual(json.loads(req.data)["messages"][0]["role"], "system")

    def test_existing_provider(self):
        os.environ.pop("GROQ_API_KEY")
        os.environ["AI_API_KEY"] = self.key
        self.send.return_value = io.BytesIO(b'{"content":[{"text":"Example"}]}')
        self.assertEqual(self.ask().json, {"answer": "Example"})
        self.assertEqual(self.send.call_args.args[0].host, "api.anthropic.com")

    def test_validation(self):
        self.assertEqual(self.ask("a"*1001).status_code, 400)
        os.environ.clear()
        self.assertEqual(self.ask().status_code, 503)
        self.send.assert_not_called()

    def test_failures(self):
        self.send.return_value = io.BytesIO(b'{"choices":[]}')
        self.assertEqual(self.ask().status_code, 502)
        self.send.side_effect = HTTPError("", 429, "Busy", {}, None)
        self.assertEqual(self.ask().status_code, 429)
