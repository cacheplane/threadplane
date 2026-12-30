// These entry points run only as disposable fixture processes. Never let a
// developer's ambient LangChain configuration trace even the negative control.
for (const key of Object.keys(process.env)) {
  if (/^(LANGCHAIN|LANGSMITH)_/.test(key)) delete process.env[key];
}
process.env.LANGCHAIN_CALLBACKS_BACKGROUND = 'false';
