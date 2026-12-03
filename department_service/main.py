import os
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException, Request, status
from pydantic import BaseModel, Field, TypeAdapter


class DepartmentCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class Department(DepartmentCreate):
    id: int


class Employee(BaseModel):
    id: int
    name: str
    department_id: int


class DepartmentWithEmployees(Department):
    employees: list[Employee]


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.departments = {
        1: Department(id=1, name="Engineering"),
        2: Department(id=2, name="Human Resources"),
    }
    app.state.next_id = 3
    async with httpx.AsyncClient(
        base_url=os.getenv("EMPLOYEE_SERVICE_URL", "http://127.0.0.1:8001"),
        timeout=5.0,
    ) as client:
        app.state.employee_client = client
        yield


app = FastAPI(title="Department Service", lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "department"}


@app.get("/departments", response_model=list[Department])
async def list_departments(request: Request) -> list[Department]:
    return list(request.app.state.departments.values())


@app.post("/departments", response_model=Department, status_code=status.HTTP_201_CREATED)
async def create_department(payload: DepartmentCreate, request: Request) -> Department:
    department = Department(id=request.app.state.next_id, **payload.model_dump())
    request.app.state.departments[department.id] = department
    request.app.state.next_id += 1
    return department


@app.get("/departments/{department_id}", response_model=Department)
async def get_department(department_id: int, request: Request) -> Department:
    department = request.app.state.departments.get(department_id)
    if department is None:
        raise HTTPException(status_code=404, detail="Department not found")
    return department


@app.get("/departments/{department_id}/employees", response_model=DepartmentWithEmployees)
async def get_department_with_employees(
    department_id: int, request: Request
) -> DepartmentWithEmployees:
    department = await get_department(department_id, request)
    try:
        response = await request.app.state.employee_client.get(
            "/employees", params={"department_id": department_id}
        )
        response.raise_for_status()
    except httpx.RequestError as exc:
        raise HTTPException(status_code=503, detail="Employee service unavailable") from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail="Employee service failed") from exc
    try:
        employees = TypeAdapter(list[Employee]).validate_python(response.json())
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="Invalid employee service response") from exc
    return DepartmentWithEmployees(**department.model_dump(), employees=employees)