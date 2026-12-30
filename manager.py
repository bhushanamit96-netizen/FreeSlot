"""Authenticated WebSocket connection manager scoped per user & society."""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from typing import Any

from fastapi import WebSocket


@dataclass
class _SocketClient:
    websocket: WebSocket
    user_id: int
    role: str
    society_id: int


class ConnectionManager:
    """Tracks live WebSocket connections and delivers role- & society-scoped events."""

    def __init__(self) -> None:
        self._clients: dict[int, list[_SocketClient]] = {}

    async def connect(self, websocket: WebSocket, *, user_id: int, role: str, society_id: int) -> None:
        await websocket.accept()
        client = _SocketClient(websocket=websocket, user_id=user_id, role=role, society_id=society_id)
        self._clients.setdefault(user_id, []).append(client)

    def disconnect(self, websocket: WebSocket, *, user_id: int) -> None:
        clients = self._clients.get(user_id)
        if not clients:
            return
        self._clients[user_id] = [c for c in clients if c.websocket is not websocket]
        if not self._clients[user_id]:
            self._clients.pop(user_id, None)

    async def _send_safe(self, client: _SocketClient, message: str) -> bool:
        try:
            await client.websocket.send_text(message)
            return True
        except Exception:
            self.disconnect(client.websocket, user_id=client.user_id)
            return False

    async def send_to_user(self, user_id: int, event_type: str, payload: dict[str, Any]) -> None:
        clients = list(self._clients.get(user_id, ()))
        if not clients:
            return
        message = json.dumps({"event": event_type, "data": payload}, default=str)
        await asyncio.gather(*(self._send_safe(c, message) for c in clients), return_exceptions=True)

    async def broadcast_to_society_role(
        self, society_id: int, role: str, event_type: str, payload: dict[str, Any]
    ) -> None:
        targets: list[_SocketClient] = []
        for clients in self._clients.values():
            for c in clients:
                if c.society_id == society_id and c.role == role:
                    targets.append(c)
        if not targets:
            return
        message = json.dumps({"event": event_type, "data": payload}, default=str)
        await asyncio.gather(*(self._send_safe(c, message) for c in targets), return_exceptions=True)


manager = ConnectionManager()
