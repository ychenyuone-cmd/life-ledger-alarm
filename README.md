# 记账闹铃（LifeLedger Alarm）

集 **极简记账** + **强提醒日程闹铃（完成 / 推迟 / 未完成持续提醒）** + **AI Agent MCP 直连** 于一体的个人生活管理系统。

## 目录结构
- `server/`：FastAPI + SQLite 后端与 `mcp_server.py`（供 Agent 直接调用记账与闹铃工具）
- `mobile/`：React + Vite + Capacitor 移动端应用（支持浏览器/PWA 使用，也支持一键打包 Android `.apk`）
- `.github/workflows/build-apk.yml`：推送代码后自动在 GitHub Actions 云端编译 `app-debug.apk` 供三星手机下载

## 快速启动
### 1. 启动后端与本地 Web 版
```powershell
cd server
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```
启动后，电脑浏览器访问 `http://127.0.0.1:8000`，同局域网的三星手机浏览器访问 `http://<你的电脑IP>:8000` 即可直接使用。

### 2. 接入 AI Agent（MCP 配置）
将 `server/mcp_server.py` 注册为 stdio MCP Server：
```json
{
  "mcpServers": {
    "life-ledger-alarm": {
      "command": "python",
      "args": ["C:/Users/18081/.gemini/antigravity/scratch/life-ledger-alarm/server/mcp_server.py"]
    }
  }
}
```

### 3. 手机下载 Android APK
将本目录推送到你的 GitHub 仓库后，在 **Actions → Build Android APK** 中直接下载生成的 `life-ledger-alarm-apk`（内含 `app-debug.apk`），在三星手机安装即可；进入 App 的 **“连接设置”** 填入后端地址即可同步。
