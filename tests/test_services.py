import unittest
from contextlib import AsyncExitStack

import httpx

from department_service.main import app as department_app
from employee_service.main import app as employee_app


class ServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.stack = AsyncExitStack()
        await self.stack.enter_async_context(employee_app.router.lifespan_context(employee_app))
        await self.stack.enter_async_context(department_app.router.lifespan_context(department_app))
        self.addAsyncCleanup(self.stack.aclose)
        self.employees = await self.stack.enter_async_context(
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=employee_app), base_url="http://employee"
            )
        )
        self.departments = await self.stack.enter_async_context(
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=department_app), base_url="http://department"
            )
        )
        employee_app.state.department_client = self.departments
        department_app.state.employee_client = self.employees

    async def test_employee_fetches_department(self):
        response = await self.employees.get("/employees/1/department")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["department"], {"id": 1, "name": "Engineering"})

    async def test_department_fetches_filtered_employees(self):
        response = await self.departments.get("/departments/2/employees")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["name"] for item in response.json()["employees"]], ["Bob"])

    async def test_create_department_and_employee(self):
        department = await self.departments.post("/departments", json={"name": "Finance"})
        self.assertEqual(department.status_code, 201)
        employee = await self.employees.post(
            "/employees", json={"name": "Carol", "department_id": department.json()["id"]}
        )
        self.assertEqual(employee.status_code, 201)
        response = await self.departments.get(f"/departments/{department.json()['id']}/employees")
        self.assertEqual(response.json()["employees"], [employee.json()])

    async def test_unknown_department_rejects_employee(self):
        response = await self.employees.post(
            "/employees", json={"name": "Carol", "department_id": 999}
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(len((await self.employees.get("/employees")).json()), 2)

    async def test_missing_records(self):
        for client, path in [
            (self.employees, "/employees/999/department"),
            (self.departments, "/departments/999/employees"),
        ]:
            with self.subTest(path=path):
                self.assertEqual((await client.get(path)).status_code, 404)

    async def test_empty_department(self):
        response = await self.departments.post("/departments", json={"name": "Legal"})
        response = await self.departments.get(f"/departments/{response.json()['id']}/employees")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["employees"], [])

    async def test_invalid_inputs(self):
        for client, path, payload in [
            (self.employees, "/employees", {"name": "", "department_id": 1}),
            (self.employees, "/employees", {"name": "Carol", "department_id": 0}),
            (self.departments, "/departments", {"name": ""}),
        ]:
            with self.subTest(payload=payload):
                self.assertEqual((await client.post(path, json=payload)).status_code, 422)

    async def test_peer_failures(self):
        def unavailable(request):
            raise httpx.ConnectError("Peer offline", request=request)

        def timeout(request):
            raise httpx.ReadTimeout("Peer timed out", request=request)

        cases = [
            (unavailable, 503),
            (timeout, 503),
            (lambda request: httpx.Response(500), 502),
            (lambda request: httpx.Response(200, json={"unexpected": True}), 502),
            (lambda request: httpx.Response(200, text="not json"), 502),
        ]
        for handler, expected_status in cases:
            async with httpx.AsyncClient(
                transport=httpx.MockTransport(handler), base_url="http://peer"
            ) as peer:
                employee_app.state.department_client = peer
                department_app.state.employee_client = peer
                for client, path in [
                    (self.employees, "/employees/1/department"),
                    (self.departments, "/departments/1/employees"),
                ]:
                    with self.subTest(path=path, expected_status=expected_status):
                        self.assertEqual((await client.get(path)).status_code, expected_status)