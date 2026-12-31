from ag_ui_langgraph import LangGraphAgent, add_langgraph_fastapi_endpoint
from fastapi import FastAPI
from langgraph.checkpoint.memory import MemorySaver

from agent import builder

app = FastAPI()
agent = LangGraphAgent(name="chat", graph=builder.compile(checkpointer=MemorySaver()), emit_raw_events=False)
add_langgraph_fastapi_endpoint(app, agent, path="/agent")
