import asyncio
import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.core.redis import get_redis
from app.core.security import decode_token

router = APIRouter()


@router.websocket("/ws/orders/{order_id}")
async def order_socket(websocket: WebSocket, order_id: str, token: str | None = None):
    await websocket.accept()
    if token:
        try:
            decode_token(token)
        except ValueError:
            await websocket.close(code=4401)
            return
    pubsub = get_redis().pubsub()
    channel = f"order:{order_id}"
    pubsub.subscribe(channel)
    try:
        while True:
            message = pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if message and message.get("type") == "message":
                await websocket.send_text(message["data"] if isinstance(message["data"], str) else json.dumps(message["data"]))
            try:
                incoming = await asyncio.wait_for(websocket.receive_text(), timeout=0.05)
                if incoming == "ping":
                    await websocket.send_text(json.dumps({"type": "pong"}))
            except (asyncio.TimeoutError, WebSocketDisconnect):
                if websocket.client_state.name != "CONNECTED":
                    break
            await asyncio.sleep(0.2)
    except WebSocketDisconnect:
        pass
    finally:
        pubsub.unsubscribe(channel)
        pubsub.close()


@router.websocket("/ws/users/{user_id}")
async def user_socket(websocket: WebSocket, user_id: str, token: str | None = None):
    await websocket.accept()
    if token:
        try:
            payload = decode_token(token)
            if payload.get("sub") != user_id:
                await websocket.close(code=4403)
                return
        except ValueError:
            await websocket.close(code=4401)
            return
    pubsub = get_redis().pubsub()
    channel = f"user:{user_id}"
    pubsub.subscribe(channel)
    try:
        while True:
            message = pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if message and message.get("type") == "message":
                await websocket.send_text(message["data"] if isinstance(message["data"], str) else json.dumps(message["data"]))
            try:
                incoming = await asyncio.wait_for(websocket.receive_text(), timeout=0.05)
                if incoming == "ping":
                    await websocket.send_text(json.dumps({"type": "pong"}))
            except (asyncio.TimeoutError, WebSocketDisconnect):
                if websocket.client_state.name != "CONNECTED":
                    break
            await asyncio.sleep(0.2)
    except WebSocketDisconnect:
        pass
    finally:
        pubsub.unsubscribe(channel)
        pubsub.close()
