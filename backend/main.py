from dotenv import load_dotenv

load_dotenv()

import logging

logging.basicConfig(level=logging.INFO)

from botkit.fastapi import bot_router
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import models  # noqa: F401
import nudges
from assistant import bot as chat_bot
from assistant import questions
from db import SessionLocal, run_migrations
from routers.budget import router as budget_router
from routers.categories import router as categories_router
from routers.dashboard import router as dashboard_router
from routers.exports import router as exports_router
from routers.goals import router as goals_router
from routers.imports import router as imports_router
from routers.plan_notes import router as plan_notes_router
from routers.recurring import router as recurring_router
from routers.rules import router as rules_router
from routers.set_asides import router as set_asides_router
from routers.settings import router as settings_router
from routers.tour import router as tour_router
from routers.transactions import router as transactions_router
from seed import run_seed

app = FastAPI(title="Household Finance")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

run_migrations()

app.include_router(imports_router)
app.include_router(transactions_router)
app.include_router(budget_router)
app.include_router(plan_notes_router)
app.include_router(rules_router)
app.include_router(dashboard_router)
app.include_router(categories_router)
app.include_router(settings_router)
app.include_router(set_asides_router)
app.include_router(recurring_router)
app.include_router(goals_router)
app.include_router(exports_router)
app.include_router(tour_router)

with SessionLocal() as session:
    run_seed(session)

# The chat (the bot kit's HTTP API) at /api/chat, made after the migrations so old chats are in its store first.
app.include_router(bot_router(chat_bot.bot()), prefix="/chat", tags=["chat"])
questions.resume()
nudges.start()  # each round asks the nudges setting (NUDGES is its default) before it writes


@app.get("/health")
def health():
    return {"status": "ok"}
