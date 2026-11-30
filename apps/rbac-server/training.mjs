const fail = (message) => {
  throw Object.assign(new Error(message), { status: 400 });
};

// `completed` is the legacy persisted archive flag, not a time-based end state.
export function trainingStatus(row, now = Date.now()) {
  if (row.status === 'cancelled') return 'cancelled';
  if (row.status === 'completed' || row.status === 'archived') return 'ended';
  const start = Date.parse(row.actualStartedAt || row.startAt),
    end = Date.parse(row.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return row.status;
  return now >= end ? 'ended' : now >= start ? 'ongoing' : 'planned';
}

export function parseTrainingParticipants(value) {
  if (value === '' || value === undefined) return [];
  if (typeof value !== 'string' || value.length > 100000)
    fail('参训名单格式无效');
  let rows;
  try {
    rows = JSON.parse(value);
  } catch {
    fail('参训名单格式无效');
  }
  if (!Array.isArray(rows) || rows.length > 500) fail('参训名单最多 500 人');
  const ids = new Set();
  for (const row of rows) {
    if (
      !row ||
      typeof row !== 'object' ||
      Object.keys(row).some(
        (key) =>
          ![
            'id',
            'employeeId',
            'name',
            'department',
            'attendance',
            'score',
          ].includes(key),
      )
    )
      fail('参训人员格式无效');
    if (
      typeof row.id !== 'string' ||
      !row.id ||
      row.id.length > 100 ||
      ids.has(row.id)
    )
      fail('参训人员标识无效或重复');
    ids.add(row.id);
    if (
      typeof row.name !== 'string' ||
      !row.name.trim() ||
      row.name.length > 100 ||
      typeof row.department !== 'string' ||
      row.department.length > 100
    )
      fail('请填写有效的参训人员姓名和部门');
    if (!['pending', 'present', 'absent', 'leave'].includes(row.attendance))
      fail('出勤状态无效');
    if (
      row.score !== null &&
      (typeof row.score !== 'number' ||
        !Number.isFinite(row.score) ||
        row.score < 0 ||
        row.score > 100)
    )
      fail('成绩应为 0 至 100 分');
  }
  return rows;
}

// Resolve new selections against employee records; never trust submitted names.
// Existing unlinked rows remain readable/editable until explicitly removed.
export function resolveTrainingParticipants(
  value,
  previous,
  employees,
  visibleEmployee,
) {
  const rows = parseTrainingParticipants(value);
  const oldRows = parseTrainingParticipants(previous || '');
  const selected = new Set();
  return JSON.stringify(
    rows.map((person) => {
      const old = oldRows.find((item) => item.id === person.id);
      if (!person.employeeId) {
        if (
          !old ||
          old.employeeId ||
          old.name !== person.name ||
          old.department !== person.department
        )
          fail('请从公司员工档案中选择参训人员');
        return person;
      }
      if (
        typeof person.employeeId !== 'string' ||
        selected.has(person.employeeId)
      )
        fail('不能重复添加同一员工');
      selected.add(person.employeeId);
      if (old && old.employeeId !== person.employeeId)
        fail('不能替换已有参训记录的员工');
      const employee = employees.find((item) => item.id === person.employeeId);
      const visible = employee && visibleEmployee(employee);
      if (
        !employee ||
        employee.status === 'left' ||
        visible?._access.fields.name !== 'full' ||
        visible?._access.fields.deptId !== 'full'
      ) {
        if (old?.employeeId === person.employeeId)
          return { ...person, name: old.name, department: old.department };
        fail('请选择有权查看的在职员工');
      }
      return { ...person, name: employee.name, department: employee.deptId };
    }),
  );
}

export function validateTraining(row, previous, now = Date.now()) {
  if (
    !Number.isFinite(Date.parse(row.startAt)) ||
    !Number.isFinite(Date.parse(row.endAt)) ||
    Date.parse(row.endAt) <= Date.parse(row.startAt)
  )
    fail('结束时间必须晚于开始时间');
  const participants = parseTrainingParticipants(row.participants);
  if (trainingStatus(row, now) === 'planned') {
    const old = parseTrainingParticipants(previous?.participants || '');
    if (
      participants.some((person) => {
        const before = old.find((item) => item.id === person.id);
        return (
          (person.attendance !== 'pending' &&
            person.attendance !== before?.attendance) ||
          (person.score !== null && person.score !== before?.score)
        );
      })
    )
      fail('培训尚未开始，请先提前开始再登记出勤或成绩');
  }
  if (!previous && row.status !== 'planned') fail('新培训必须从已计划开始');
  if (
    previous &&
    previous.status !== row.status &&
    !(
      {
        planned: ['ongoing', 'completed'],
        ongoing: ['completed'],
        completed: [],
      }[previous.status] || []
    ).includes(row.status)
  )
    fail('培训状态变更无效，已归档培训不能重新开启');
  if (
    previous?.status !== row.status &&
    row.status === 'ongoing' &&
    !participants.length
  )
    fail('请先添加参训人员');
  if (previous?.status !== row.status && row.status === 'completed') {
    if (now < Date.parse(row.endAt)) fail('培训尚未结束，不能归档');
    if (
      !participants.length ||
      participants.some((person) => person.attendance === 'pending')
    )
      fail('请先完成参训人员出勤登记');
    if (!String(row.summary || '').trim()) fail('请先填写培训总结');
  }
}
