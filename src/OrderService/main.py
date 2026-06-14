"""
Order Service — simplified version for pipeline demo.
Used as the build target in the secure CI pipeline.
"""
import uuid
from datetime import datetime
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Order Service", version="1.0.0")


class OrderRequest(BaseModel):
    symbol: str
    side: str
    quantity: float
    order_type: str = "MARKET"
    trader_id: str


@app.get("/health")
async def health():
    return {"status": "healthy", "service": "order-service", "version": "1.0.0"}


@app.post("/api/orders")
async def create_order(request: OrderRequest):
    return {
        "order_id": str(uuid.uuid4()),
        "symbol": request.symbol,
        "side": request.side,
        "quantity": request.quantity,
        "status": "ACCEPTED",
        "created_at": datetime.utcnow().isoformat()
    }
