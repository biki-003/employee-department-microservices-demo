import os
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import FastAPI, HTTPException, Query, Request, status
from pydantic import BaseModel, Field


class EmployeeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    department_id: int = Field(gt=0)


class Employee(EmployeeCreate):
    id: int


class Department(BaseModel):
    id: int
    name: str


class EmployeeWithDepartment(Employee):
    department: Department


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.employees = {
        1: Employee(id=1, name="Alice", department_id=1),
        2: Employee(id=2, name="Bob", department_id=2),
    }
    app.state.next_id = 3
    async with httpx.AsyncClient(
        base_url=os.getenv("DEPARTMENT_SERVICE_URL", "http://127.0.0.1:8002"),
        timeout=5.0,
    ) as client:
        app.state.department_client = client
        yield


app = FastAPI(title="Employee Service", lifespan=lifespan)


async def fetch_department(request: Request, department_id: int) -> Department:
    try:
        response = await request.app.state.department_client.get(
            f"/departments/{department_id}"
        )
        if response.status_code == 404:
            raise HTTPException(status_code=404, detail="Department not found")
        response.raise_for_status()
    except httpx.RequestError as exc:
        raise HTTPException(status_code=503, detail="Department service unavailable") from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail="Department service failed") from exc
    try:
        return Department.model_validate(response.json())
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="Invalid department service response") from exc


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "employee"}


@app.get("/employees", response_model=list[Employee])
async def list_employees(
    request: Request, department_id: Annotated[int | None, Query(gt=0)] = None
) -> list[Employee]:
    return [
        employee
        for employee in request.app.state.employees.values()
        if department_id is None or employee.department_id == department_id
    ]


@app.post("/employees", response_model=Employee, status_code=status.HTTP_201_CREATED)
async def create_employee(payload: EmployeeCreate, request: Request) -> Employee:
    await fetch_department(request, payload.department_id)
    employee = Employee(id=request.app.state.next_id, **payload.model_dump())
    request.app.state.employees[employee.id] = employee
    request.app.state.next_id += 1
    return employee


@app.get("/employees/{employee_id}", response_model=Employee)
async def get_employee(employee_id: int, request: Request) -> Employee:
    employee = request.app.state.employees.get(employee_id)
    if employee is None:
        raise HTTPException(status_code=404, detail="Employee not found")
    return employee


@app.get("/employees/{employee_id}/department", response_model=EmployeeWithDepartment)
async def get_employee_with_department(
    employee_id: int, request: Request
) -> EmployeeWithDepartment:
    employee = await get_employee(employee_id, request)
    department = await fetch_department(request, employee.department_id)
    return EmployeeWithDepartment(**employee.model_dump(), department=department)