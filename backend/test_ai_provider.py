"""Provider contract tests isolated from campus data and external networks."""
import io
import httpx
from types import SimpleNamespace
from groq import APIStatusError
import os
import secrets
import unittest
from unittest.mock import patch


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
        sdk = patch("extra.Groq")
        extra.active_model.cache_clear()
        self.addCleanup(extra.active_model.cache_clear)
        client = sdk.start().return_value.__enter__.return_value
        client.models.list.return_value.data = [SimpleNamespace(id="openai/gpt-oss-20b", active=True)]
        self.complete = client.chat.completions.create
        self.addCleanup(sdk.stop)

    def ask(self, question="What is a variable?"):
        return self.client.post("/api/ai", json={"question": question})

    def test_groq(self):
        self.complete.return_value.choices[0].message.content = "Example"
        self.assertEqual(self.ask().json, {"answer": "Example"})
        self.assertEqual(self.complete.call_args.kwargs["model"], "openai/gpt-oss-20b")
        self.assertEqual(self.complete.call_args.kwargs["messages"][0]["role"], "system")
        self.send.assert_not_called()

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
        self.complete.return_value.choices = []
        self.assertEqual(self.ask().status_code, 502)
        for status, expected in [(403, 503), (401, 503), (429, 429), (500, 502)]:
            response = httpx.Response(status, request=httpx.Request("POST", "https://api.groq.com"))
            self.complete.side_effect = APIStatusError("Provider failure", response=response, body=None)
            self.assertEqual(self.ask().status_code, expected)
