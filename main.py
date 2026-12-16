"""启动入口。

在 PyCharm 里直接运行本文件，或在项目根目录执行 `python main.py`，
然后访问 http://127.0.0.1:8000 （开发前端时用 web 目录下的 `npm run dev`，访问 5173 端口）。
"""

import uvicorn

from app.config import settings

if __name__ == "__main__":
    host, port = settings.bind_host, settings.bind_port
    where = f"{host}:{port}" + ("（所有网卡）" if host == "0.0.0.0" else "")
    print(f"直播预告图生成器已启动：{where}", flush=True)
    uvicorn.run("app.main:app", host=host, port=port, log_level="info")
