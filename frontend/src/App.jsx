import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Check,
  CircleAlert,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";

async function request(path, options) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.detail ?? `Request failed (${response.status})`);
  }
  return body;
}

function App() {
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [selectedDepartmentId, setSelectedDepartmentId] = useState(null);
  const [departmentDetail, setDepartmentDetail] = useState(null);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(null);
  const [name, setName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function loadDirectory() {
    const [employeeData, departmentData] = await Promise.all([
      request("/api/employees"),
      request("/api/departments"),
    ]);
    setEmployees(employeeData);
    setDepartments(departmentData);
  }

  useEffect(() => {
    loadDirectory().catch((error) => setNotice({ type: "error", text: error.message }));
  }, []);

  useEffect(() => {
    if (selectedDepartmentId === null) {
      setDepartmentDetail(null);
      return;
    }
    request(`/api/departments/${selectedDepartmentId}/employees`)
      .then(setDepartmentDetail)
      .catch((error) => setNotice({ type: "error", text: error.message }));
  }, [selectedDepartmentId]);

  const departmentNames = new Map(departments.map((department) => [department.id, department.name]));
  const normalizedQuery = query.trim().toLowerCase();
  const visibleEmployees = employees.filter((employee) => {
    const matchesDepartment =
      selectedDepartmentId === null || employee.department_id === selectedDepartmentId;
    const matchesQuery =
      !normalizedQuery ||
      employee.name.toLowerCase().includes(normalizedQuery) ||
      departmentNames.get(employee.department_id)?.toLowerCase().includes(normalizedQuery);
    return matchesDepartment && matchesQuery;
  });

  function openForm(kind) {
    setName("");
    setDepartmentId(departments[0] ? String(departments[0].id) : "");
    setNotice(null);
    setForm(kind);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (form === "department") {
        await request("/api/departments", {
          method: "POST",
          body: JSON.stringify({ name: name.trim() }),
        });
      } else {
        await request("/api/employees", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), department_id: Number(departmentId) }),
        });
      }
      await loadDirectory();
      setForm(null);
      setNotice({ type: "success", text: `${form === "employee" ? "Employee" : "Department"} added` });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="People Desk home">
          <span className="brand-mark"><Users size={17} strokeWidth={2.2} /></span>
          <span>people<span className="brand-light">desk</span></span>
        </a>
        <div className="service-status"><span className="status-dot" /> DIRECTORY <span className="status-divider">/</span> LIVE
        </div>
      </header>

      <section className="intro" id="top">
        <div>
          <p className="eyebrow">WORKSPACE <span>/</span> PEOPLE</p>
          <h1>People, in one place.</h1>
          <p className="intro-copy">A clear view of your teams and the people behind them.</p>
        </div>
        <div className="intro-stats" aria-label="Directory totals">
          <div className="stat"><span className="stat-value">{employees.length.toString().padStart(2, "0")}</span><span className="stat-label">PEOPLE</span></div>
          <div className="stat"><span className="stat-value">{departments.length.toString().padStart(2, "0")}</span><span className="stat-label">TEAMS</span></div>
        </div>
      </section>

      {notice && (
        <div className={`notice ${notice.type}`} role="status">
          {notice.type === "error" ? <CircleAlert size={17} /> : <Check size={17} />}
          <span>{notice.text}</span>
          <button className="icon-button notice-close" onClick={() => setNotice(null)} aria-label="Dismiss message"><X size={16} /></button>
        </div>
      )}

      <section className="directory-layout">
        <div className="people-panel">
          <div className="section-heading">
            <div className="section-title-wrap">
              <span className="section-index">01</span>
              <div><h2>People</h2><p>{selectedDepartmentId === null ? "Everyone across your teams" : `Filtered by ${departmentNames.get(selectedDepartmentId) ?? "team"}`}</p></div>
            </div>
            <button className="primary-button" onClick={() => openForm("employee")}><Plus size={16} /> Add person</button>
          </div>

          <div className="table-toolbar">
            <label className="search-box">
              <Search size={16} aria-hidden="true" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people or teams" aria-label="Search people or teams" />
              {query && <button className="icon-button clear-search" onClick={() => setQuery("")} aria-label="Clear search"><X size={14} /></button>}
            </label>
            {selectedDepartmentId !== null && <button className="text-button" onClick={() => setSelectedDepartmentId(null)}>Clear filter <X size={14} /></button>}
          </div>

          <div className="employee-table-wrap">
            <table className="employee-table">
              <thead><tr><th>NAME</th><th>TEAM</th><th className="table-end">ID</th></tr></thead>
              <tbody>
                {visibleEmployees.map((employee) => (
                  <tr key={employee.id}>
                    <td><span className="person-avatar">{employee.name.trim().charAt(0).toUpperCase()}</span><span className="person-name">{employee.name}</span></td>
                    <td><span className="team-label">{departmentNames.get(employee.department_id) ?? "Unknown team"}</span></td>
                    <td className="table-end id-cell">#{String(employee.id).padStart(3, "0")}</td>
                  </tr>
                ))}
                {visibleEmployees.length === 0 && <tr><td className="empty-state" colSpan="3">No people match this view.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="table-foot"><span>SHOWING {visibleEmployees.length} OF {employees.length} PEOPLE</span><span>EMPLOYEE SERVICE <span className="mini-dot" /></span></div>
        </div>

        <aside className="teams-panel">
          <div className="section-heading team-heading">
            <div className="section-title-wrap">
              <span className="section-index">02</span>
              <div><h2>Teams</h2><p>Browse by department</p></div>
            </div>
            <button className="icon-button add-team" onClick={() => openForm("department")} aria-label="Add team" title="Add team"><Plus size={18} /></button>
          </div>

          {form && (
            <form className="inline-form" onSubmit={handleSubmit}>
              <label htmlFor="new-name">{form === "employee" ? "PERSON NAME" : "TEAM NAME"}</label>
              <input id="new-name" autoFocus required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder={form === "employee" ? "e.g. Jordan Lee" : "e.g. Product"} />
              {form === "employee" && (
                <>
                  <label htmlFor="new-department">TEAM</label>
                  <select id="new-department" required value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                    <option value="" disabled>Select a team</option>
                    {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
                  </select>
                  {departments.length === 0 && <p className="form-hint">Add a team before adding a person.</p>}
                </>
              )}
              <div className="form-actions">
                <button className="text-button" type="button" onClick={() => setForm(null)}>Cancel</button>
                <button className="primary-button small" type="submit" disabled={busy || (form === "employee" && departments.length === 0)}>{busy ? "Saving…" : "Save"}</button>
              </div>
            </form>
          )}

          <div className="team-list">
            {departments.map((department) => {
              const count = employees.filter((employee) => employee.department_id === department.id).length;
              const selected = selectedDepartmentId === department.id;
              return (
                <button key={department.id} className={`team-row${selected ? " selected" : ""}`} onClick={() => setSelectedDepartmentId(selected ? null : department.id)} aria-pressed={selected}>
                  <span className="team-icon"><Building2 size={17} /></span>
                  <span className="team-info"><span className="team-name">{department.name}</span><span className="team-count">{count} {count === 1 ? "person" : "people"}</span></span>
                  <ArrowUpRight size={16} className="team-arrow" />
                </button>
              );
            })}
            {departments.length === 0 && <p className="empty-teams">No teams yet. Add one to get started.</p>}
          </div>

          {departmentDetail && (
            <div className="team-detail">
              <div className="detail-kicker">TEAM SNAPSHOT</div>
              <h3>{departmentDetail.name}</h3>
              <p>{departmentDetail.employees.length === 0 ? "No people assigned yet." : `${departmentDetail.employees.length} ${departmentDetail.employees.length === 1 ? "person" : "people"} in this team`}</p>
              <div className="detail-people">
                {departmentDetail.employees.map((employee) => <span key={employee.id}>{employee.name}</span>)}
              </div>
              <span className="service-caption">DEPARTMENT + EMPLOYEE SERVICES <span className="mini-dot" /></span>
            </div>
          )}
        </aside>
      </section>

      <footer className="page-footer"><span>PEOPLE DESK <span className="footer-separator">/</span> INTERNAL DIRECTORY</span><span>CONNECTED TO TWO SERVICES</span></footer>
    </main>
  );
}

export default App;