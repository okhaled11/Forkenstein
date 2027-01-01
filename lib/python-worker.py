"""Process JSON cases inside the selected isolated or explicitly trusted runner."""
import asyncio
import importlib
import inspect
import json
from pathlib import Path
import sys
import time

data = json.loads(sys.stdin.buffer.read())
for name, body in data["files"].items():
    target = Path(name)
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("x", encoding="utf8", newline="") as handle:
        handle.write(body)

sys.path.insert(0, str(Path.cwd()))
entry = Path(data["entry"])
module_name = ".".join(entry.with_suffix("").parts)
module = importlib.import_module(module_name)
if Path(module.__file__).resolve() != entry.resolve():
    raise ValueError("Entry conflicts with another module")
results = []
for call in data["calls"]:
    function = getattr(module, call["fn"])
    if not callable(function):
        raise TypeError("Missing function")
    returned = False
    try:
        start = time.perf_counter()
        value = function(*call["args"])
        if inspect.isawaitable(value):
            value = asyncio.run(value)
        returned = True
        if json.loads(json.dumps(value, allow_nan=False)) != value:
            raise TypeError("Output must round-trip as JSON")
        results.append({"value": value, "ms": (time.perf_counter() - start) * 1000})
    except Exception as error:
        if returned:
            raise
        results.append({"error": str(error)[:300], "exception": type(error).__name__})
print(json.dumps(results, allow_nan=False))
