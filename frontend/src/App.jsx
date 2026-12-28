
import React, { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard, CheckSquare, Users, FolderKanban, Activity,
  Settings, Plus, Search, ChevronDown, CircleHelp, Menu,
  LogOut, UserPlus, ShieldCheck, Layers, MessageSquare, CalendarDays,
  X, Send, Clock3, AlertTriangle, CircleCheck, ArrowUpRight,
  ListTodo, BriefcaseBusiness, RefreshCw
} from "lucide-react";
import api from "./api";
import Login from "./Login";

const nav = [
  ["Overview", LayoutDashboard],
  ["My Tasks", CheckSquare],
  ["Projects", FolderKanban],
  ["Team", Users],
  ["Activity", Activity],
];

const statusFromAPI = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  REVIEW: "Review",
  DONE: "Done",
};

const statusToAPI = {
  "To do": "TODO",
  "In progress": "IN_PROGRESS",
  Review: "REVIEW",
  Done: "DONE",
};

const roleLabels = {
  COMPANY_ADMIN: "Company Admin",
  MANAGER: "Manager",
  EMPLOYEE: "Employee",
};

function getList(data) {
  if (Array.isArray(data)) return data;
  return data?.results || [];
}

function getErrorMessage(err, fallback) {
  const data = err.response?.data;

  if (typeof data?.detail === "string") return data.detail;
  if (typeof data?.error === "string") return data.error;

  if (data && typeof data === "object") {
    const firstValue = Object.values(data)[0];

    if (Array.isArray(firstValue)) return firstValue[0];
    if (typeof firstValue === "string") return firstValue;
  }

  return fallback;
}

function formatDate(value) {
  if (!value || value === "No date") return "No due date";

  const date = new Date(`${value}T00:00:00`);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}

function isOverdue(value, status) {
  if (!value || value === "No date" || status === "Done") return false;

  const date = new Date(`${value}T23:59:59`);

  return !Number.isNaN(date.getTime()) && date < new Date();
}

function initials(value = "U") {
  return String(value).slice(0, 2).toUpperCase();
}

function activityLabel(item) {
  const action = String(item.action || "").toLowerCase();

  const labels = {
    "task.created": "created a task",
    "task.updated": "updated a task",
    "task.deleted": "deleted a task",
    "task.status_updated": "changed a task status",
    "comment.created": "commented on a task",
    "project.created": "created a project",
    "member.added": "added a workspace member",
    "membership.created": "added a workspace member",
    "member.role_changed": "changed a member's role",
    "team.created": "created a team",
  };

  return labels[action] || action.replace(/[._]/g, " ") || "performed an action";
}

function activityEntityLabel(value) {
  const labels = {
    task: "Task",
    taskcomment: "Comment",
    project: "Project",
    team: "Team",
    membership: "Member",
    company: "Workspace",
  };

  return labels[String(value || "").toLowerCase()] || "Workspace update";
}

function activityDescription(item) {
  const details = item.details || {};
  const action = String(item.action || "").toLowerCase();

  const statusNames = {
    TODO: "To do",
    IN_PROGRESS: "In progress",
    REVIEW: "Review",
    DONE: "Done",
  };

  // Task updates
  if (action === "task.updated" || action === "task.status_updated") {
    const before = details.before || {};
    const after = details.after || {};

    if (
      before.status &&
      after.status &&
      before.status !== after.status
    ) {
      return `Status changed from ${
        statusNames[before.status] || before.status
      } to ${statusNames[after.status] || after.status}`;
    }

    if (before.assignee_id !== after.assignee_id) {
      return "Task assignment updated";
    }

    if (before.priority !== after.priority) {
      return "Task priority updated";
    }

    return details.title || "Task details updated";
  }

  // Comments
  if (action === "comment.created") {
    if (details.task_title) {
      return `Comment added to ${details.task_title}`;
    }

    return details.task_id
      ? `Comment added to task #${details.task_id}`
      : "A new comment was added";
  }

  // Member activity
  if (action === "member.added" || action === "membership.created") {
    const email = details.email || details.user_email;
    const role = details.role
      ? roleLabels[details.role] || details.role
      : "";

    if (email && role) return `${email} joined as ${role}`;
    if (email) return email;
    if (role) return `Added as ${role}`;

    return "A new member joined the workspace";
  }

  if (action === "member.role_changed") {
    const from = roleLabels[details.from] || details.from;
    const to = roleLabels[details.to] || details.to;

    if (from && to) {
      return `Role changed from ${from} to ${to}`;
    }

    return "Workspace member role updated";
  }

  // Project activity
  if (action === "project.created") {
    return details.name || details.title || "A new project was created";
  }

  // Team activity
  if (action === "team.created") {
    return details.name || details.title || "A new team was created";
  }

  // Task creation and deletion
  if (action === "task.created") {
    return details.title || "A new task was created";
  }

  if (action === "task.deleted") {
    return details.title || "A task was deleted";
  }

  return details.description || "Workspace information updated";
}

function App() {
  const [authenticated, setAuthenticated] = useState(
    Boolean(localStorage.getItem("access_token"))
  );

  const [companies, setCompanies] = useState([]);
  const [company, setCompany] = useState(null);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [members, setMembers] = useState([]);
  const [teams, setTeams] = useState([]);
  const [activities, setActivities] = useState([]);

  const [loading, setLoading] = useState(false);
  const [teamLoading, setTeamLoading] = useState(false);
  const [activityLoading, setActivityLoading] = useState(false);
  const [error, setError] = useState("");

  const [companyName, setCompanyName] = useState("");
  const [active, setActive] = useState("Overview");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [projectFilter, setProjectFilter] = useState("All");
  const [mobile, setMobile] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [taskStatus, setTaskStatus] = useState("To do");
  const [taskPriority, setTaskPriority] = useState("MEDIUM");
  const [selectedProject, setSelectedProject] = useState("");
  const [selectedAssignee, setSelectedAssignee] = useState("");
  const [dueDate, setDueDate] = useState("");

  const [selectedTask, setSelectedTask] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState("");
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentError, setCommentError] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);

  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState("EMPLOYEE");
  const [teamName, setTeamName] = useState("");
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [teamMessage, setTeamMessage] = useState("");
  const [teamError, setTeamError] = useState("");

  const isAdmin = company?.role === "COMPANY_ADMIN";

  const canManageTasks = [
    "COMPANY_ADMIN",
    "MANAGER",
  ].includes(company?.role);

  const canManageTeams = canManageTasks;
  const currentUserId = Number(company?.current_user_id);

  const logout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");

    setAuthenticated(false);
    setCompanies([]);
    setCompany(null);
    setProjects([]);
    setTasks([]);
    setMembers([]);
    setTeams([]);
    setActivities([]);
    setSelectedTask(null);
  };

  const loadTeamData = async (selected) => {
    if (!selected) return;

    setTeamLoading(true);
    setTeamError("");

    try {
      const [memberResponse, teamResponse] = await Promise.all([
        api.get(`companies/${selected.id}/members/`),
        api.get(`companies/${selected.id}/teams/`),
      ]);

      setMembers(getList(memberResponse.data));
      setTeams(getList(teamResponse.data));
    } catch (err) {
      setTeamError(
        getErrorMessage(
          err,
          "Unable to load team information. Please try again."
        )
      );
    } finally {
      setTeamLoading(false);
    }
  };

  const loadActivity = async (selected = company) => {
    if (!selected) return;

    setActivityLoading(true);

    try {
      const response = await api.get(
        `companies/${selected.id}/activity/`
      );

      setActivities(getList(response.data));
    } catch (err) {
      setError(
        getErrorMessage(err, "Unable to load workspace activity.")
      );
    } finally {
      setActivityLoading(false);
    }
  };

  const selectCompany = async (selected) => {
    setCompany(selected);
    setError("");
    setSelectedTask(null);
    setActivities([]);

    try {
      const [projectResponse, taskResponse] = await Promise.all([
        api.get(`companies/${selected.id}/projects/`),
        api.get(`companies/${selected.id}/tasks/`),
      ]);

      setProjects(getList(projectResponse.data));

      setTasks(
        getList(taskResponse.data).map((task) => ({
          id: task.id,
          title: task.title,
          description: task.description || "",
          project: task.project_name || `Project #${task.project}`,
          projectId: task.project,
          assigneeId: task.assignee,
          assignee:
            task.assignee_detail?.username ||
            task.assignee_detail?.email ||
            "Unassigned",
          initials: initials(
            task.assignee_detail?.username || "U"
          ),
          priority: task.priority
            ? task.priority.charAt(0) +
              task.priority.slice(1).toLowerCase()
            : "Medium",
          status: statusFromAPI[task.status] || task.status,
          due: task.due_date || "No date",
        }))
      );

      await Promise.all([
        loadTeamData(selected),
        loadActivity(selected),
      ]);
    } catch (err) {
      setError(
        getErrorMessage(err, "Could not load workspace data.")
      );
    }
  };

  const loadWorkspace = async () => {
    setLoading(true);
    setError("");

    try {
      const response = await api.get("companies/mine/");
      const list = getList(response.data);

      setCompanies(list);

      if (list.length > 0) {
        await selectCompany(list[0]);
      } else {
        setCompany(null);
      }
    } catch (err) {
      if (err.response?.status === 401) {
        logout();
      } else {
        setError("Unable to load your workspaces. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authenticated) loadWorkspace();
  }, [authenticated]);

  useEffect(() => {
    if (active === "Activity" && company) {
      loadActivity(company);
    }
  }, [active, company?.id]);

  const createCompany = async (e) => {
    e.preventDefault();

    if (!companyName.trim()) return;

    const slug = companyName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    try {
      setLoading(true);

      await api.post("companies/", {
        name: companyName.trim(),
        slug,
      });

      setCompanyName("");
      await loadWorkspace();
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          "Unable to create company. Please try another company name."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const createProject = async () => {
    if (!company || !canManageTasks) return;

    const name = window.prompt("Enter your project name:");

    if (!name?.trim()) return;

    try {
      await api.post(`companies/${company.id}/projects/`, {
        name: name.trim(),
        description: "",
        team: null,
      });

      await selectCompany(company);
      setActive("Projects");
    } catch (err) {
      setError(getErrorMessage(err, "Could not create project."));
    }
  };

  const resetTaskForm = () => {
    setTitle("");
    setDescription("");
    setTaskStatus("To do");
    setTaskPriority("MEDIUM");
    setSelectedProject("");
    setSelectedAssignee("");
    setDueDate("");
  };

  const addTask = async (e) => {
    e?.preventDefault();

    if (
      !title.trim() ||
      !selectedProject ||
      !company ||
      !canManageTasks
    ) {
      return;
    }

    try {
      setError("");

      await api.post(`companies/${company.id}/tasks/`, {
        title: title.trim(),
        description: description.trim(),
        project: Number(selectedProject),
        status: statusToAPI[taskStatus],
        priority: taskPriority,
        assignee: selectedAssignee
          ? Number(selectedAssignee)
          : null,
        due_date: dueDate || null,
      });

      resetTaskForm();
      setShowForm(false);

      await selectCompany(company);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to create task."));
    }
  };

  const changeStatus = async (id, next) => {
    if (!company) return;

    const previous = tasks;

    setTasks((current) =>
      current.map((task) =>
        task.id === id
          ? { ...task, status: next }
          : task
      )
    );

    try {
      await api.patch(
        `companies/${company.id}/tasks/${id}/`,
        { status: statusToAPI[next] }
      );

      if (selectedTask?.id === id) {
        setSelectedTask((current) => ({
          ...current,
          status: next,
        }));
      }
    } catch (err) {
      setTasks(previous);

      setError(
        getErrorMessage(
          err,
          "Could not update task status. Your role may not allow this change."
        )
      );
    }
  };

  const openTaskDetails = async (task) => {
    if (!company) return;

    setSelectedTask(task);
    setComments([]);
    setCommentText("");
    setCommentError("");
    setCommentsLoading(true);

    try {
      const response = await api.get(
        `companies/${company.id}/tasks/${task.id}/comments/`
      );

      setComments(getList(response.data));
    } catch (err) {
      setCommentError(
        getErrorMessage(err, "Unable to load comments.")
      );
    } finally {
      setCommentsLoading(false);
    }
  };

  const addComment = async (e) => {
    e.preventDefault();

    if (!company || !selectedTask || !commentText.trim()) {
      return;
    }

    setCommentSubmitting(true);
    setCommentError("");

    try {
      const response = await api.post(
        `companies/${company.id}/tasks/${selectedTask.id}/comments/`,
        { body: commentText.trim() }
      );

      setComments((current) => [...current, response.data]);
      setCommentText("");

      loadActivity(company);
    } catch (err) {
      setCommentError(
        getErrorMessage(err, "Could not add your comment.")
      );
    } finally {
      setCommentSubmitting(false);
    }
  };

  const addMember = async (e) => {
    e.preventDefault();

    if (!company || !memberEmail.trim()) return;

    setTeamError("");
    setTeamMessage("");

    try {
      await api.post(
        `companies/${company.id}/members/`,
        {
          email: memberEmail.trim(),
          role: memberRole,
        }
      );

      setMemberEmail("");
      setMemberRole("EMPLOYEE");
      setTeamMessage("Member added successfully.");

      await loadTeamData(company);
      loadActivity(company);
    } catch (err) {
      setTeamError(getErrorMessage(err, "Could not add member."));
    }
  };

  const changeMemberRole = async (membershipId, role) => {
    if (!company || !isAdmin) return;

    setTeamError("");
    setTeamMessage("");

    try {
      await api.patch(
        `companies/${company.id}/members/${membershipId}/`,
        { role }
      );

      setTeamMessage("Member role updated.");

      await loadTeamData(company);
      loadActivity(company);
    } catch (err) {
      setTeamError(
        getErrorMessage(err, "Could not update this member's role.")
      );

      await loadTeamData(company);
    }
  };

  const createTeam = async (e) => {
    e.preventDefault();

    if (!company || !teamName.trim()) return;

    setTeamError("");
    setTeamMessage("");

    try {
      await api.post(`companies/${company.id}/teams/`, {
        name: teamName.trim(),
        members: selectedMembers.map(Number),
      });

      setTeamName("");
      setSelectedMembers([]);
      setTeamMessage("Team created successfully.");

      await loadTeamData(company);
      loadActivity(company);
    } catch (err) {
      setTeamError(
        getErrorMessage(
          err,
          "Could not create team. Check your permissions and selected members."
        )
      );
    }
  };

  const toggleTeamMember = (memberId) => {
    setSelectedMembers((current) =>
      current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : [...current, memberId]
    );
  };

  const myTasks = useMemo(
    () =>
      tasks.filter(
        (task) => Number(task.assigneeId) === currentUserId
      ),
    [tasks, currentUserId]
  );

  const completedCount = tasks.filter(
    (task) => task.status === "Done"
  ).length;

  const inProgressCount = tasks.filter(
    (task) => task.status === "In progress"
  ).length;

  const overdueTasks = tasks.filter(
    (task) => isOverdue(task.due, task.status)
  );

  const completionRate = tasks.length
    ? Math.round((completedCount / tasks.length) * 100)
    : 0;

  const projectStats = useMemo(
    () =>
      projects.map((project) => {
        const projectTasks = tasks.filter(
          (task) =>
            Number(task.projectId) === Number(project.id)
        );

        const done = projectTasks.filter(
          (task) => task.status === "Done"
        ).length;

        return {
          ...project,
          taskCount: projectTasks.length,
          doneCount: done,
          progress: projectTasks.length
            ? Math.round((done / projectTasks.length) * 100)
            : 0,
          openCount: projectTasks.length - done,
        };
      }),
    [projects, tasks]
  );

  const visible = useMemo(() => {
    const source =
      active === "My Tasks" ? myTasks : tasks;

    return source.filter(
      (task) =>
        (filter === "All" || task.status === filter) &&
        (projectFilter === "All" ||
          Number(task.projectId) === Number(projectFilter)) &&
        task.title.toLowerCase().includes(query.toLowerCase())
    );
  }, [
    tasks,
    myTasks,
    active,
    filter,
    query,
    projectFilter,
  ]);

  const canUpdateTask = (task) =>
    canManageTasks ||
    Number(task.assigneeId) === currentUserId;

  if (!authenticated) {
    return <Login onLogin={() => setAuthenticated(true)} />;
  }

  if (loading && !company && companies.length === 0) {
    return (
      <div className="loading-screen">
        <div className="loading-mark">T</div>
        <span>Loading TeamFlow...</span>
      </div>
    );
  }

  if (!company) {
    return (
      <div className="modal-backdrop">
        <form
          className="modal workspace-create"
          onSubmit={createCompany}
        >
          <div className="brand-mark">T</div>
          <span className="eyebrow">GET STARTED</span>
          <h2>Create your workspace</h2>
          <p>
            Create a company workspace to start organizing
            your team's work.
          </p>

          <label>Company name</label>

          <input
            className="modal-input"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="e.g. Acme Studio"
            required
          />

          {error && (
            <p className="error-message">{error}</p>
          )}

          <button className="primary-btn" disabled={loading}>
            {loading ? "Creating..." : "Create workspace"}
          </button>

          <button
            type="button"
            className="outline-btn"
            onClick={logout}
          >
            Log out
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">T</div>
          <span>teamflow</span>

          <button
            className="mobile-close"
            onClick={() => setMobile(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <div className="workspace">
          <div className="company-icon">
            {initials(company.name || "T")}
          </div>

          <span>
            <b>{company.name}</b>
            <small>
              {roleLabels[company.role] || "Workspace"}
            </small>
          </span>

          <ChevronDown size={16} />
        </div>

        <div className="nav-label">MENU</div>

        <nav>
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              className={`nav-item ${
                active === name ? "selected" : ""
              }`}
              onClick={() => {
                setActive(name);
                setMobile(false);
                setTeamMessage("");
                setTeamError("");
                setProjectFilter("All");
              }}
            >
              <Icon size={18} />
              {name}

              {name === "My Tasks" && (
                <span className="nav-count">
                  {myTasks.length}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="sidebar-note-icon">
              <ShieldCheck size={16} />
            </span>

            <div>
              <b>Workspace secure</b>
              <small>Private team environment</small>
            </div>
          </div>

          <button
            className="nav-item"
            onClick={() =>
              setError("Workspace settings are not available yet.")
            }
          >
            <Settings size={18} />
            Settings
          </button>

          <button
            className="nav-item"
            onClick={() =>
              setError(
                "Need help? Contact your workspace administrator."
              )
            }
          >
            <CircleHelp size={18} />
            Help & support
          </button>

          <div className="profile">
            <div className="avatar purple">
              {initials(company.name || "TF")}
            </div>

            <span>
              <b>{company.name}</b>
              <small>
                {roleLabels[company.role] || "Member"}
              </small>
            </span>

            <button
              className="icon-btn"
              onClick={logout}
              title="Log out"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}

      <main className="main">
        <header className="topbar">
          <button
            className="hamburger"
            onClick={() => setMobile(!mobile)}
          >
            <Menu />
          </button>

          <div className="crumb">
            Workspace <span>/</span> <b>{active}</b>
          </div>

          <div className="top-actions">
            <div className="topbar-context">
              {new Date().toLocaleDateString(undefined, {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
            </div>

            <button
              className="icon-btn"
              title="Refresh workspace"
              onClick={() => selectCompany(company)}
            >
              <RefreshCw size={17} />
            </button>

            <div className="top-avatar">
              {initials(company.name || "TF")}
            </div>
          </div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                TEAM WORKSPACE
                <span className="eyebrow-dot" />
                {company.name}
              </div>

              <h1>
                {active === "Overview"
                  ? "Welcome to TeamFlow"
                  : active === "Team"
                    ? "Team management"
                    : active === "Projects"
                      ? "Projects"
                      : active === "Activity"
                        ? "Activity"
                        : "My tasks"}
              </h1>

              <p>
                {active === "Overview"
                  ? "A clear view of your team's workload and progress."
                  : active === "Team"
                    ? "Manage your company members, roles and teams."
                    : active === "My Tasks"
                      ? "Your assigned work, priorities and upcoming deadlines."
                      : active === "Projects"
                        ? "Track project progress and the work behind each delivery."
                        : "A chronological record of changes across your workspace."}
              </p>
            </div>

            {canManageTasks &&
              active !== "Team" &&
              active !== "Activity" && (
                <button
                  className="primary-btn"
                  onClick={() => setShowForm(true)}
                >
                  <Plus size={17} />
                  Create task
                </button>
              )}
          </div>

          {error && (
            <div className="global-alert">
              <AlertTriangle size={16} />
              {error}

              <button onClick={() => setError("")}>
                <X size={15} />
              </button>
            </div>
          )}

          {active === "Team" ? (
            <section className="team-page">
              <div className="team-summary">
                <SummaryCard
                  icon={<Users size={19} />}
                  label="Company members"
                  value={members.length}
                />

                <SummaryCard
                  icon={<Layers size={19} />}
                  label="Teams"
                  value={teams.length}
                />

                <SummaryCard
                  icon={<ShieldCheck size={19} />}
                  label="Your role"
                  value={roleLabels[company.role] || "Member"}
                  compact
                />
              </div>

              {teamError && (
                <div className="team-alert error">
                  {teamError}
                </div>
              )}

              {teamMessage && (
                <div className="team-alert success">
                  {teamMessage}
                </div>
              )}

              <div className="team-layout">
                <section className="panel team-panel">
                  <div className="panel-head">
                    <div>
                      <h3>Company members</h3>
                      <p>
                        People who have access to this workspace
                      </p>
                    </div>

                    <span className="member-count">
                      {members.length} members
                    </span>
                  </div>

                  {teamLoading ? (
                    <div className="empty">
                      Loading members...
                    </div>
                  ) : members.length === 0 ? (
                    <div className="empty">
                      No members found in this workspace.
                    </div>
                  ) : (
                    <div className="member-list">
                      {members.map((membership) => {
                        const user =
                          membership.user_detail || {};

                        const username =
                          user.username || user.email || "User";

                        return (
                          <div
                            className="member-row"
                            key={membership.id}
                          >
                            <div className="member-identity">
                              <div className="avatar purple">
                                {initials(username)}
                              </div>

                              <div className="member-info">
                                <strong>{username}</strong>
                                <span>
                                  {user.email ||
                                    "No email available"}
                                </span>
                              </div>
                            </div>

                            <div className="member-role">
                              {isAdmin ? (
                                <select
                                  value={membership.role}
                                  onChange={(e) =>
                                    changeMemberRole(
                                      membership.id,
                                      e.target.value
                                    )
                                  }
                                  aria-label={`Role for ${username}`}
                                >
                                  <option value="COMPANY_ADMIN">
                                    Company Admin
                                  </option>
                                  <option value="MANAGER">
                                    Manager
                                  </option>
                                  <option value="EMPLOYEE">
                                    Employee
                                  </option>
                                </select>
                              ) : (
                                <span
                                  className={`role-pill ${membership.role?.toLowerCase()}`}
                                >
                                  {roleLabels[membership.role] ||
                                    membership.role}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {isAdmin && (
                  <section className="panel team-panel add-member-panel">
                    <div className="panel-head">
                      <div>
                        <h3>
                          <UserPlus size={16} />
                          Add a member
                        </h3>
                        <p>
                          Invite an existing TeamFlow account
                          to this workspace.
                        </p>
                      </div>
                    </div>

                    <form onSubmit={addMember}>
                      <label htmlFor="member-email">
                        User email
                      </label>

                      <input
                        id="member-email"
                        className="modal-input"
                        type="email"
                        value={memberEmail}
                        onChange={(e) =>
                          setMemberEmail(e.target.value)
                        }
                        placeholder="name@example.com"
                        required
                      />

                      <label htmlFor="member-role">
                        Workspace role
                      </label>

                      <select
                        id="member-role"
                        className="modal-input"
                        value={memberRole}
                        onChange={(e) =>
                          setMemberRole(e.target.value)
                        }
                      >
                        <option value="EMPLOYEE">
                          Employee
                        </option>
                        <option value="MANAGER">
                          Manager
                        </option>
                      </select>

                      <button
                        className="primary-btn team-submit"
                        type="submit"
                        disabled={!memberEmail.trim()}
                      >
                        <UserPlus size={15} />
                        Add member
                      </button>
                    </form>

                    <p className="form-hint">
                      The person must already have a registered
                      TeamFlow account.
                    </p>
                  </section>
                )}
              </div>

              <section className="panel team-panel teams-section">
                <div className="panel-head">
                  <div>
                    <h3>Company teams</h3>
                    <p>
                      Organize members into focused working groups.
                    </p>
                  </div>

                  <span className="member-count">
                    {teams.length} teams
                  </span>
                </div>

                {canManageTeams && (
                  <form
                    className="create-team-form"
                    onSubmit={createTeam}
                  >
                    <div className="create-team-fields">
                      <div className="team-name-field">
                        <label htmlFor="team-name">
                          Team name
                        </label>

                        <input
                          id="team-name"
                          className="modal-input"
                          value={teamName}
                          onChange={(e) =>
                            setTeamName(e.target.value)
                          }
                          placeholder="e.g. Frontend Development"
                          required
                        />
                      </div>

                      <div className="team-members-field">
                        <label>Select members</label>

                        <div className="team-member-options">
                          {members.length === 0 ? (
                            <span className="form-hint">
                              Add company members first.
                            </span>
                          ) : (
                            members.map((membership) => {
                              const user =
                                membership.user_detail || {};

                              return (
                                <label
                                  className="team-member-option"
                                  key={membership.id}
                                >
                                  <input
                                    type="checkbox"
                                    checked={selectedMembers.includes(
                                      membership.user
                                    )}
                                    onChange={() =>
                                      toggleTeamMember(
                                        membership.user
                                      )
                                    }
                                  />

                                  <span>
                                    {user.username ||
                                      user.email ||
                                      `User ${membership.user}`}
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      className="primary-btn team-submit"
                      type="submit"
                      disabled={!teamName.trim()}
                    >
                      <Plus size={15} />
                      Create team
                    </button>
                  </form>
                )}

                {teams.length === 0 ? (
                  <div className="empty team-empty">
                    No teams created yet.
                    {canManageTeams &&
                      " Create your first team above."}
                  </div>
                ) : (
                  <div className="team-cards">
                    {teams.map((team) => {
                      const teamMembers =
                        team.members_detail || [];

                      return (
                        <article
                          className="team-card"
                          key={team.id}
                        >
                          <div className="team-card-top">
                            <div className="team-card-icon">
                              <Users size={18} />
                            </div>

                            <span>
                              {teamMembers.length} members
                            </span>
                          </div>

                          <h4>{team.name}</h4>

                          <div className="team-card-members">
                            {teamMembers.length ? (
                              teamMembers.map((member) => (
                                <span
                                  className="team-member-name"
                                  key={member.id}
                                >
                                  {member.username}
                                </span>
                              ))
                            ) : (
                              <span className="form-hint">
                                No members assigned
                              </span>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </section>
          ) : active === "Projects" ? (
            <section className="projects-page">
              <div className="section-toolbar">
                <div>
                  <h2>
                    All projects <span>{projects.length}</span>
                  </h2>
                  <p>
                    Project health is calculated from its task
                    completion.
                  </p>
                </div>

                {canManageTasks && (
                  <button
                    className="outline-btn"
                    onClick={createProject}
                  >
                    <Plus size={15} />
                    New project
                  </button>
                )}
              </div>

              {projectStats.length === 0 ? (
                <div className="panel empty-state">
                  <div className="empty-state-icon">
                    <BriefcaseBusiness size={25} />
                  </div>

                  <h3>No projects yet</h3>
                  <p>
                    Create a project to group tasks and track
                    delivery progress.
                  </p>

                  {canManageTasks && (
                    <button
                      className="primary-btn"
                      onClick={createProject}
                    >
                      <Plus size={16} />
                      Create first project
                    </button>
                  )}
                </div>
              ) : (
                <div className="project-grid">
                  {projectStats.map((project, index) => (
                    <article
                      className="project-card"
                      key={project.id}
                    >
                      <div className="project-card-top">
                        <div
                          className={`project-symbol symbol-${index % 4}`}
                        >
                          <FolderKanban size={20} />
                        </div>

                        <span className="project-status">
                          {project.taskCount === 0
                            ? "Not started"
                            : project.progress === 100
                              ? "Completed"
                              : "In progress"}
                        </span>
                      </div>

                      <h3>{project.name}</h3>

                      <p className="project-description">
                        {project.description ||
                          "A shared workspace project for planning and delivery."}
                      </p>

                      <div className="project-progress-label">
                        <span>Completion</span>
                        <strong>{project.progress}%</strong>
                      </div>

                      <div className="progress-track">
                        <span
                          style={{
                            width: `${project.progress}%`,
                          }}
                        />
                      </div>

                      <div className="project-metrics">
                        <div>
                          <strong>{project.taskCount}</strong>
                          <span>Total tasks</span>
                        </div>

                        <div>
                          <strong>{project.doneCount}</strong>
                          <span>Completed</span>
                        </div>

                        <div>
                          <strong>{project.openCount}</strong>
                          <span>Remaining</span>
                        </div>
                      </div>

                      <button
                        className="project-link"
                        onClick={() => {
                          setProjectFilter(String(project.id));
                          setFilter("All");
                          setQuery("");
                          setActive("Overview");
                        }}
                      >
                        View project tasks
                        <ArrowUpRight size={16} />
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : active === "Activity" ? (
            <section className="activity-page">
              <div className="section-toolbar">
                <div>
                  <h2>Workspace history</h2>
                  <p>
                    Recent actions recorded by TeamFlow.
                  </p>
                </div>

                <button
                  className="outline-btn"
                  onClick={() => loadActivity(company)}
                  disabled={activityLoading}
                >
                  <RefreshCw size={15} />
                  Refresh
                </button>
              </div>

              <div className="panel activity-panel">
                {activityLoading ? (
                  <div className="empty">
                    Loading activity...
                  </div>
                ) : activities.length === 0 ? (
                  <div className="empty-state compact">
                    <div className="empty-state-icon">
                      <Activity size={23} />
                    </div>

                    <h3>No activity recorded yet</h3>

                    <p>
                      New tasks, comments and workspace changes
                      will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="activity-list">
                    {activities.map((item) => (
                      <div
                        className="activity-item"
                        key={item.id}
                      >
                        <div className="activity-avatar">
                          {initials(item.actor_name || "U")}
                        </div>

                        <div className="activity-copy">
                          <div>
                            <strong>
                              {item.actor_name ||
                                "A team member"}
                            </strong>{" "}
                            {activityLabel(item)}
                          </div>

                          <p>{activityDescription(item)}</p>

                          <time>
                            {item.created_at
                              ? new Date(
                                  item.created_at
                                ).toLocaleString()
                              : "Recently"}
                          </time>
                        </div>

                        <span className="activity-kind">
                          {activityEntityLabel(item.entity_type)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          ) : (
            <>
              {active === "Overview" && (
                <>
                  <section className="stats">
                    <Stat
                      label="Total tasks"
                      value={tasks.length}
                      note="Across your workspace"
                      icon={<ListTodo size={19} />}
                      tone="blue"
                    />

                    <Stat
                      label="In progress"
                      value={inProgressCount}
                      note="Currently being worked on"
                      icon={<Clock3 size={19} />}
                      tone="violet"
                    />

                    <Stat
                      label="Completed"
                      value={completedCount}
                      note={`${completionRate}% completion rate`}
                      icon={<CircleCheck size={19} />}
                      tone="green"
                    />

                    <Stat
                      label="Overdue"
                      value={overdueTasks.length}
                      note="Past due and not completed"
                      icon={<AlertTriangle size={19} />}
                      tone="orange"
                    />
                  </section>

                  <section className="overview-grid">
                    <div className="panel completion-panel">
                      <div className="panel-head">
                        <div>
                          <h3>Delivery progress</h3>
                          <p>
                            Overall task completion across this
                            workspace
                          </p>
                        </div>

                        <span className="completion-value">
                          {completionRate}%
                        </span>
                      </div>

                      <div className="large-progress">
                        <span
                          style={{
                            width: `${completionRate}%`,
                          }}
                        />
                      </div>

                      <div className="progress-legend">
                        <span>
                          <i className="legend-dot done" />
                          {completedCount} completed
                        </span>

                        <span>
                          <i className="legend-dot active" />
                          {inProgressCount} in progress
                        </span>

                        <span>
                          <i className="legend-dot todo" />
                          {tasks.length -
                            completedCount -
                            inProgressCount}{" "}
                          other
                        </span>
                      </div>
                    </div>

                    <div className="panel overview-side">
                      <div className="panel-head">
                        <div>
                          <h3>Workspace snapshot</h3>
                          <p>Current team capacity</p>
                        </div>
                      </div>

                      <div className="snapshot-row">
                        <span>
                          <Users size={17} />
                          Members
                        </span>
                        <strong>{members.length}</strong>
                      </div>

                      <div className="snapshot-row">
                        <span>
                          <Layers size={17} />
                          Teams
                        </span>
                        <strong>{teams.length}</strong>
                      </div>

                      <div className="snapshot-row">
                        <span>
                          <FolderKanban size={17} />
                          Projects
                        </span>
                        <strong>{projects.length}</strong>
                      </div>

                      <div className="snapshot-row">
                        <span>
                          <AlertTriangle size={17} />
                          Overdue tasks
                        </span>

                        <strong
                          className={
                            overdueTasks.length
                              ? "text-warning"
                              : ""
                          }
                        >
                          {overdueTasks.length}
                        </strong>
                      </div>
                    </div>
                  </section>
                </>
              )}

              <section className="panel tasks-panel">
                <div className="panel-head task-head">
                  <div>
                    <h3>
                      {active === "My Tasks"
                        ? "My tasks"
                        : projectFilter !== "All"
                          ? `Tasks in ${
                              projects.find(
                                (p) =>
                                  String(p.id) ===
                                  String(projectFilter)
                              )?.name || "project"
                            }`
                          : active === "Overview"
                            ? "Task overview"
                            : "Tasks"}
                    </h3>

                    <p>
                      {active === "My Tasks"
                        ? "Tasks assigned to your account"
                        : "Manage and track your team's work"}
                    </p>
                  </div>

                  {canManageTasks && (
                    <button
                      className="outline-btn"
                      onClick={createProject}
                    >
                      <Plus size={15} />
                      New project
                    </button>
                  )}
                </div>

                <div className="task-toolbar">
                  <div className="searchbox">
                    <Search size={16} />

                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search tasks..."
                    />
                  </div>

                  <div className="filters">
                    {active !== "My Tasks" && (
                      <select
                        value={projectFilter}
                        onChange={(e) =>
                          setProjectFilter(e.target.value)
                        }
                      >
                        <option value="All">All projects</option>

                        {projects.map((project) => (
                          <option
                            key={project.id}
                            value={project.id}
                          >
                            {project.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <select
                      value={filter}
                      onChange={(e) =>
                        setFilter(e.target.value)
                      }
                    >
                      <option>All</option>
                      <option>To do</option>
                      <option>In progress</option>
                      <option>Review</option>
                      <option>Done</option>
                    </select>
                  </div>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>TASK</th>
                        <th>ASSIGNEE</th>
                        <th>PRIORITY</th>
                        <th>STATUS</th>
                        <th>DUE DATE</th>
                        <th>COMMENTS</th>
                      </tr>
                    </thead>

                    <tbody>
                      {visible.map((task) => (
                        <tr key={task.id}>
                          <td>
                            <div className="task-name">
                              <button
                                className={`task-check ${
                                  task.status === "Done"
                                    ? "checked"
                                    : ""
                                }`}
                                disabled={!canUpdateTask(task)}
                                onClick={() =>
                                  changeStatus(
                                    task.id,
                                    task.status === "Done"
                                      ? "To do"
                                      : "Done"
                                  )
                                }
                              >
                                {task.status === "Done" ? "✓" : ""}
                              </button>

                              <span>
                                <b
                                  onClick={() =>
                                    openTaskDetails(task)
                                  }
                                >
                                  {task.title}
                                </b>

                                <small>{task.project}</small>
                              </span>
                            </div>
                          </td>

                          <td>
                            <div className="assignee">
                              <span className="avatar purple">
                                {task.initials}
                              </span>
                              {task.assignee}
                            </div>
                          </td>

                          <td>
                            <span
                              className={`priority ${task.priority.toLowerCase()}`}
                            >
                              ● {task.priority}
                            </span>
                          </td>

                          <td>
                            {canUpdateTask(task) ? (
                              <select
                                className={`status-select ${task.status
                                  .toLowerCase()
                                  .replace(" ", "-")}`}
                                value={task.status}
                                onChange={(e) =>
                                  changeStatus(
                                    task.id,
                                    e.target.value
                                  )
                                }
                              >
                                <option>To do</option>
                                <option>In progress</option>
                                <option>Review</option>
                                <option>Done</option>
                              </select>
                            ) : (
                              <span className="role-pill">
                                {task.status}
                              </span>
                            )}
                          </td>

                          <td
                            className={`due ${
                              isOverdue(task.due, task.status)
                                ? "overdue"
                                : ""
                            }`}
                          >
                            {isOverdue(task.due, task.status) && (
                              <AlertTriangle size={13} />
                            )}
                            {formatDate(task.due)}
                          </td>

                          <td>
                            <button
                              className="icon-btn"
                              title="Open task and comments"
                              onClick={() =>
                                openTaskDetails(task)
                              }
                            >
                              <MessageSquare size={17} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {visible.length === 0 && (
                    <div className="empty">
                      {active === "My Tasks"
                        ? "No tasks are currently assigned to you."
                        : "No tasks match these filters."}
                    </div>
                  )}
                </div>

                <div className="table-footer">
                  <span>
                    Showing <b>{visible.length}</b> of{" "}
                    <b>
                      {active === "My Tasks"
                        ? myTasks.length
                        : projectFilter !== "All"
                          ? tasks.filter(
                              (t) =>
                                Number(t.projectId) ===
                                Number(projectFilter)
                            ).length
                          : tasks.length}
                    </b>{" "}
                    tasks
                  </span>

                  {projectFilter !== "All" && (
                    <button
                      onClick={() => setProjectFilter("All")}
                    >
                      Clear project filter
                    </button>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </main>

      {showForm && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setShowForm(false);
            resetTaskForm();
          }}
        >
          <form
            className="modal"
            onSubmit={addTask}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-title">
              <div>
                <h2>Create a task</h2>
                <p>Add and assign work to your team.</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  resetTaskForm();
                }}
              >
                <X size={18} />
              </button>
            </div>

            <label>Task name</label>

            <input
              className="modal-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Prepare sprint plan"
              required
              autoFocus
            />

            <label>Description</label>

            <textarea
              className="modal-input"
              value={description}
              onChange={(e) =>
                setDescription(e.target.value)
              }
              placeholder="Describe the task..."
              rows={3}
            />

            <label>Project</label>

            <select
              className="modal-input"
              value={selectedProject}
              onChange={(e) =>
                setSelectedProject(e.target.value)
              }
              required
            >
              <option value="">Select a project</option>

              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>

            <label>Assign to</label>

            <select
              className="modal-input"
              value={selectedAssignee}
              onChange={(e) =>
                setSelectedAssignee(e.target.value)
              }
            >
              <option value="">Unassigned</option>

              {members.map((member) => (
                <option
                  key={member.user}
                  value={member.user}
                >
                  {member.user_detail?.username ||
                    member.user_detail?.email ||
                    `User ${member.user}`}
                </option>
              ))}
            </select>

            <label>Priority</label>

            <select
              className="modal-input"
              value={taskPriority}
              onChange={(e) =>
                setTaskPriority(e.target.value)
              }
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>

            <label>Due date</label>

            <input
              className="modal-input"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />

            <label>Initial status</label>

            <select
              className="modal-input"
              value={taskStatus}
              onChange={(e) =>
                setTaskStatus(e.target.value)
              }
            >
              <option>To do</option>
              <option>In progress</option>
              <option>Review</option>
            </select>

            {projects.length === 0 && (
              <p className="error-message">
                Create a project before creating a task.
              </p>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="outline-btn"
                onClick={() => {
                  setShowForm(false);
                  resetTaskForm();
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="primary-btn"
                disabled={
                  !title.trim() ||
                  !selectedProject ||
                  projects.length === 0
                }
              >
                Create task
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedTask && (
        <div
          className="modal-backdrop"
          onClick={() => setSelectedTask(null)}
        >
          <div
            className="modal task-detail-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-title">
              <div>
                <span className="eyebrow">TASK DETAILS</span>
                <h2>{selectedTask.title}</h2>
                <p>{selectedTask.project}</p>
              </div>

              <button onClick={() => setSelectedTask(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="detail-description">
              <strong>Description</strong>
              <p>
                {selectedTask.description ||
                  "No description provided."}
              </p>
            </div>

            <div className="detail-meta">
              <span>
                <strong>Assignee:</strong>{" "}
                {selectedTask.assignee}
              </span>

              <span>
                <strong>Priority:</strong>{" "}
                {selectedTask.priority}
              </span>

              <span>
                <strong>Status:</strong>{" "}
                {selectedTask.status}
              </span>

              <span>
                <CalendarDays size={14} />
                {formatDate(selectedTask.due)}
              </span>
            </div>

            <div className="modal-divider" />

            <h3 className="comments-heading">
              Comments <span>{comments.length}</span>
            </h3>

            {commentError && (
              <p className="error-message">
                {commentError}
              </p>
            )}

            <div className="comments-list">
              {commentsLoading ? (
                <p className="empty">Loading comments...</p>
              ) : comments.length === 0 ? (
                <p className="empty">
                  No comments yet. Start the conversation.
                </p>
              ) : (
                comments.map((comment) => (
                  <div
                    className="comment-item"
                    key={comment.id}
                  >
                    <div className="comment-avatar">
                      {initials(
                        comment.author_detail?.username ||
                          comment.author_name ||
                          "U"
                      )}
                    </div>

                    <div>
                      <strong>
                        {comment.author_detail?.username ||
                          comment.author_name ||
                          `User ${comment.author}`}
                      </strong>

                      <p>{comment.body}</p>

                      <small>
                        {comment.created_at
                          ? new Date(
                              comment.created_at
                            ).toLocaleString()
                          : ""}
                      </small>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={addComment}
              className="comment-form"
            >
              <label htmlFor="task-comment">
                Add a comment
              </label>

              <textarea
                id="task-comment"
                className="modal-input"
                rows={3}
                value={commentText}
                onChange={(e) =>
                  setCommentText(e.target.value)
                }
                placeholder="Write your comment..."
                required
              />

              <div className="modal-actions">
                <button
                  type="button"
                  className="outline-btn"
                  onClick={() => setSelectedTask(null)}
                >
                  Close
                </button>

                <button
                  type="submit"
                  className="primary-btn"
                  disabled={
                    !commentText.trim() ||
                    commentSubmitting
                  }
                >
                  <Send size={15} />
                  {commentSubmitting
                    ? "Sending..."
                    : "Send comment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, note, icon, tone }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <i className={`stat-icon ${tone}`}>{icon}</i>
      </div>

      <div className="stat-value">{value}</div>
      <div className="stat-note">{note}</div>
    </div>
  );
}

function SummaryCard({ icon, label, value, compact }) {
  return (
    <div className="team-summary-card">
      <div className="team-summary-icon">{icon}</div>

      <div>
        <span>{label}</span>
        <strong className={compact ? "role-summary" : ""}>
          {value}
        </strong>
      </div>
    </div>
  );
}

export default App;
