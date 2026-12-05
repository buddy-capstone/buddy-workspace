"""Tests never reach a real model: the keys a developer keeps in ``apps/api/.env`` are blanked for the whole run.

An environment variable wins over the env file, so an empty one here hides the file's value. A test that wants a
model puts a fake one in place itself.
"""
import os

os.environ["OPENAI_API_KEY"] = ""
os.environ["ANTHROPIC_API_KEY"] = ""
os.environ["AI_PROVIDER"] = "auto"
