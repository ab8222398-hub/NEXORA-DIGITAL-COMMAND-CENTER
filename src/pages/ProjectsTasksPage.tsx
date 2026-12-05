import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  FolderPlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useNexora } from '../context/NexoraContext';
import {
  PRIORITY_ORDER,
  PriorityBadge,
  PrioritySelector,
} from '../components/PriorityBadge';
import {
  createProject,
  createTask,
  deleteProjectAndUnlinkTasks,
  deleteTask,
  toggleTaskStatus,
  updateProject,
  updateTask,
} from '../lib/nexoraDb';
import {
  FIELD_LIMITS,
  PriorityLevel,
  ProjectAccent,
  ProjectItem,
  ProjectStatus,
  TaskItem,
  TaskStatus,
} from '../types/nexora';

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done',
};

export function ProjectsTasksPage() {
  const {
    firebaseUser,
    projects,
    tasks,
    dataLoading,
    showToast,
    navigationIntent,
    clearNavigationIntent,
  } = useNexora();

  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityLevel>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!navigationIntent) return;
    if (navigationIntent.projectId !== undefined || navigationIntent.taskQuery !== undefined) {
      setSelectedProjectId(navigationIntent.projectId || 'all');
      setStatusFilter('all');
      setPriorityFilter('all');
      setSearchQuery(navigationIntent.taskQuery || '');
      clearNavigationIntent();
    }
  }, [navigationIntent, clearNavigationIntent]);

  // Project Modal State
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectItem | null>(null);
  const [projTitle, setProjTitle] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projStatus, setProjStatus] = useState<ProjectStatus>('active');
  const [projPriority, setProjPriority] = useState<PriorityLevel>('high');
  const [projAccent, setProjAccent] = useState<ProjectAccent>('cyan');
  const [projDueDate, setProjDueDate] = useState('');
  const [savingProj, setSavingProj] = useState(false);

  // Task Modal State
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskProjectId, setTaskProjectId] = useState('');
  const [taskStatus, setTaskStatus] = useState<TaskStatus>('todo');
  const [taskPriority, setTaskPriority] = useState<PriorityLevel>('medium');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskMinutes, setTaskMinutes] = useState(30);
  const [savingTask, setSavingTask] = useState(false);

  const openNewProject = () => {
    setEditingProject(null);
    setProjTitle('');
    setProjDesc('');
    setProjStatus('active');
    setProjPriority('high');
    setProjAccent('cyan');
    setProjDueDate('');
    setProjectModalOpen(true);
  };

  const openEditProject = (proj: ProjectItem) => {
    setEditingProject(proj);
    setProjTitle(proj.title);
    setProjDesc(proj.description);
    setProjStatus(proj.status);
    setProjPriority(proj.priority);
    setProjAccent(proj.accent);
    setProjDueDate(proj.dueDate);
    setProjectModalOpen(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !projTitle.trim()) return;
    setSavingProj(true);
    try {
      const payload = {
        title: projTitle.trim(),
        description: projDesc.trim(),
        status: projStatus,
        priority: projPriority,
        accent: projAccent,
        dueDate: projDueDate.trim(),
      };
      if (editingProject) {
        await updateProject(firebaseUser.uid, editingProject.id, payload);
        showToast('Project updated.');
      } else {
        await createProject(firebaseUser.uid, payload);
        showToast('Project created.');
      }
      setProjectModalOpen(false);
    } finally {
      setSavingProj(false);
    }
  };

  const handleDeleteProject = async (proj: ProjectItem) => {
    if (!firebaseUser) return;
    const linked = tasks.filter((t) => t.projectId === proj.id);
    await deleteProjectAndUnlinkTasks(firebaseUser.uid, proj.id, linked, proj.title);
    if (selectedProjectId === proj.id) setSelectedProjectId('all');
    showToast('Project removed.');
  };

  const openNewTask = () => {
    setEditingTask(null);
    setTaskTitle('');
    setTaskNotes('');
    setTaskProjectId(selectedProjectId !== 'all' ? selectedProjectId : '');
    setTaskStatus('todo');
    setTaskPriority('medium');
    setTaskDueDate('');
    setTaskMinutes(30);
    setTaskModalOpen(true);
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setTaskTitle(task.title);
    setTaskNotes(task.notes);
    setTaskProjectId(task.projectId);
    setTaskStatus(task.status);
    setTaskPriority(task.priority);
    setTaskDueDate(task.dueDate);
    setTaskMinutes(task.estimatedMinutes);
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !taskTitle.trim()) return;
    setSavingTask(true);
    try {
      if (editingTask) {
        await updateTask(firebaseUser.uid, editingTask.id, {
          projectId: taskProjectId,
          title: taskTitle.trim(),
          notes: taskNotes.trim(),
          status: taskStatus,
          priority: taskPriority,
          dueDate: taskDueDate.trim(),
          estimatedMinutes: taskMinutes,
          completedAt:
            taskStatus === 'done'
              ? editingTask.completedAt || new Date().toISOString()
              : '',
        });
        showToast('Task updated.');
      } else {
        await createTask(firebaseUser.uid, {
          projectId: taskProjectId,
          title: taskTitle.trim(),
          notes: taskNotes.trim(),
          status: taskStatus,
          priority: taskPriority,
          dueDate: taskDueDate.trim(),
          estimatedMinutes: taskMinutes,
        });
        showToast('Task created.');
      }
      setTaskModalOpen(false);
    } finally {
      setSavingTask(false);
    }
  };

  const handleCycleTaskStatus = async (task: TaskItem) => {
    if (!firebaseUser) return;
    const next: TaskStatus =
      task.status === 'todo'
        ? 'in_progress'
        : task.status === 'in_progress'
        ? 'done'
        : 'todo';
    await toggleTaskStatus(firebaseUser.uid, task, next);
  };

  const handleDeleteTask = async (task: TaskItem) => {
    if (!firebaseUser) return;
    await deleteTask(firebaseUser.uid, task.id, task.title);
    showToast('Task deleted.');
  };

  const projectMap = useMemo(() => {
    const map = new Map<string, ProjectItem>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const sortedProjects = useMemo(
    () =>
      [...projects].sort(
        (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
      ),
    [projects]
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (selectedProjectId !== 'all' && t.projectId !== selectedProjectId) return false;
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (q && !t.title.toLowerCase().includes(q) && !t.notes.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (a.status !== 'done' && b.status === 'done') return -1;
        return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      });
  }, [tasks, selectedProjectId, statusFilter, priorityFilter, searchQuery]);

  if (dataLoading) {
    return (
      <div className="space-y-6">
        <div className="h-32 rounded-2xl nexora-glass animate-pulse" />
        <div className="h-72 rounded-2xl nexora-glass animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-semibold text-white">Projects & Tasks</h2>
          <p className="text-sm text-slate-400">
            Organize multi-step projects and execute prioritized tasks.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={openNewProject}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-700 bg-slate-900/70 text-slate-200 hover:border-cyan-400/50 text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 text-cyan-300" />
            New Project
          </button>
          <button
            type="button"
            onClick={openNewTask}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 hover:bg-cyan-400 text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Task
          </button>
        </div>
      </div>

      {/* Projects Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-200">Projects ({projects.length})</h3>
          {selectedProjectId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedProjectId('all')}
              className="text-xs text-cyan-300 hover:underline"
            >
              Show All Tasks
            </button>
          )}
        </div>

        {projects.length === 0 ? (
          <div className="nexora-glass rounded-2xl p-6 text-center space-y-2">
            <p className="text-sm text-slate-300">No projects yet.</p>
            <p className="text-xs text-slate-400">
              Create a project to group related tasks and track deadlines.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedProjects.map((proj) => {
              const projTasks = tasks.filter((t) => t.projectId === proj.id);
              const doneCount = projTasks.filter((t) => t.status === 'done').length;
              const inProgressCount = projTasks.filter((t) => t.status === 'in_progress').length;
              const openCount = projTasks.length - doneCount;
              const pct = projTasks.length > 0 ? Math.round((doneCount / projTasks.length) * 100) : 0;
              const isSelected = selectedProjectId === proj.id;

              const radius = 21;
              const circumference = 2 * Math.PI * radius;
              const dashOffset = circumference * (1 - pct / 100);
              const strokeColor =
                pct === 100 && projTasks.length > 0
                  ? '#34D399'
                  : proj.accent === 'purple'
                    ? '#A855F7'
                    : proj.accent === 'blue'
                      ? '#3B82F6'
                      : proj.accent === 'emerald'
                        ? '#10B981'
                        : proj.accent === 'amber'
                          ? '#F59E0B'
                          : '#22D3EE';

              return (
                <div
                  key={proj.id}
                  onClick={() => setSelectedProjectId(isSelected ? 'all' : proj.id)}
                  className={`nexora-glass rounded-2xl p-4 cursor-pointer transition-colors flex flex-col justify-between gap-3.5 ${
                    isSelected ? 'border-cyan-400/70 bg-cyan-500/5' : 'hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-semibold text-white truncate">{proj.title}</h4>
                          <PriorityBadge priority={proj.priority} compact />
                        </div>
                        <p className="text-xs text-slate-400">
                          {proj.status}
                          {proj.dueDate ? ` · ${proj.dueDate}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openEditProject(proj)}
                          aria-label={`Edit ${proj.title}`}
                          className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProject(proj)}
                          aria-label={`Delete ${proj.title}`}
                          className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/70"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {proj.description && (
                      <p className="text-xs text-slate-400 line-clamp-2">{proj.description}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="relative w-12 h-12 shrink-0 flex items-center justify-center"
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${proj.title} task completion ${pct}%`}
                      >
                        <svg className="w-12 h-12 -rotate-90" viewBox="0 0 52 52">
                          <circle
                            cx="26"
                            cy="26"
                            r={radius}
                            fill="none"
                            stroke="rgba(148,163,184,0.16)"
                            strokeWidth="4.5"
                          />
                          <circle
                            cx="26"
                            cy="26"
                            r={radius}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth="4.5"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={dashOffset}
                            className="transition-[stroke-dashoffset] duration-300"
                          />
                        </svg>
                        <span className="absolute text-[11px] font-mono font-semibold tabular-nums text-white">
                          {pct}%
                        </span>
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-mono tabular-nums text-slate-200">
                          {doneCount}/{projTasks.length} tasks done
                        </p>
                        <p className="text-[11px] text-slate-400 truncate">
                          {projTasks.length === 0
                            ? 'No assigned tasks'
                            : openCount === 0
                              ? 'All tasks completed'
                              : `${openCount} remaining${inProgressCount > 0 ? ` · ${inProgressCount} active` : ''}`}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Task Filter Bar + Queue */}
      <section className="nexora-glass rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/70 border border-slate-800 w-fit">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'todo', label: 'To Do' },
                    { id: 'in_progress', label: 'In Progress' },
                    { id: 'done', label: 'Done' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      statusFilter === tab.id
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-950/70 border border-slate-800 w-fit">
                {(
                  [
                    { id: 'all', label: 'Any Priority' },
                    { id: 'critical', label: 'Critical' },
                    { id: 'high', label: 'High' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'low', label: 'Low' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPriorityFilter(tab.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      priorityFilter === tab.id
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks..."
                className="w-full min-h-[40px] pl-10 pr-4 rounded-xl bg-slate-950/70 border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="py-12 text-center space-y-2.5">
            <p className="text-sm font-medium text-slate-300">No matching tasks found</p>
            <p className="text-xs text-slate-400">
              {tasks.length === 0
                ? 'Add your first task to start tracking execution.'
                : 'Adjust your project or status filters to view other tasks.'}
            </p>
            <button
              type="button"
              onClick={openNewTask}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-xs font-semibold hover:bg-cyan-500/25 transition-colors"
            >
              Create Task
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-800/70">
            {filteredTasks.map((task) => {
              const parentProject = task.projectId ? projectMap.get(task.projectId) : undefined;
              const isDone = task.status === 'done';
              return (
                <li
                  key={task.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => void handleCycleTaskStatus(task)}
                      aria-label={`Cycle status for ${task.title}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-cyan-300 transition-colors shrink-0"
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5 text-cyan-400" />
                      ) : task.status === 'in_progress' ? (
                        <Clock className="w-5 h-5 text-purple-400" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p
                          className={`text-sm font-medium break-words ${
                            isDone ? 'line-through text-slate-500' : 'text-white'
                          }`}
                        >
                          {task.title}
                        </p>
                        <PriorityBadge priority={task.priority} compact />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                        <span>{STATUS_LABELS[task.status]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{task.estimatedMinutes}m</span>
                        {parentProject && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-cyan-300">{parentProject.title}</span>
                          </>
                        )}
                        {task.dueDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">Due {task.dueDate}</span>
                          </>
                        )}
                      </div>
                      {task.notes && (
                        <p className="text-xs text-slate-500 line-clamp-2">{task.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditTask(task)}
                      aria-label={`Edit ${task.title}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTask(task)}
                      aria-label={`Delete ${task.title}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800/70 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Project Modal */}
      {projectModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg nexora-glass-elevated rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">
                {editingProject ? 'Edit Project' : 'Create Project'}
              </h3>
              <button
                type="button"
                onClick={() => setProjectModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProject} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Title</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.projectTitleMax}
                  value={projTitle}
                  onChange={(e) => setProjTitle(e.target.value)}
                  placeholder="Project title"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Description</label>
                <textarea
                  rows={3}
                  maxLength={FIELD_LIMITS.projectDescMax}
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  placeholder="Scope and objectives..."
                  className="w-full p-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Priority Level</label>
                <PrioritySelector value={projPriority} onChange={setProjPriority} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
                  <select
                    value={projStatus}
                    onChange={(e) => setProjStatus(e.target.value as ProjectStatus)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={projDueDate}
                    onChange={(e) => setProjDueDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setProjectModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-slate-300 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProj}
                  className="min-h-[44px] px-5 rounded-xl bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400 disabled:opacity-60"
                >
                  {savingProj ? 'Saving...' : 'Save Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Task Modal */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg nexora-glass-elevated rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">
                {editingTask ? 'Edit Task' : 'Create Task'}
              </h3>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Task Title</label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.taskTitleMax}
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="What needs to get done?"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes</label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.taskNotesMax}
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  placeholder="Additional context or acceptance criteria..."
                  className="w-full p-3.5 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Project</label>
                  <select
                    value={taskProjectId}
                    onChange={(e) => setTaskProjectId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="">Personal Inbox (No Project)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Status</label>
                  <select
                    value={taskStatus}
                    onChange={(e) => setTaskStatus(e.target.value as TaskStatus)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="done">Done</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Priority Level</label>
                <PrioritySelector value={taskPriority} onChange={setTaskPriority} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Est. Minutes</label>
                  <input
                    type="number"
                    min={5}
                    max={480}
                    step={5}
                    value={taskMinutes}
                    onChange={(e) => setTaskMinutes(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-slate-950/70 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-700 text-slate-300 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTask}
                  className="min-h-[44px] px-5 rounded-xl bg-cyan-500 text-slate-950 text-sm font-semibold hover:bg-cyan-400 disabled:opacity-60"
                >
                  {savingTask ? 'Saving...' : 'Save Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
