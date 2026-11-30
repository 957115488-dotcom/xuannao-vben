<script setup lang="ts">
import { useFilterDraft } from '#/components/people-office/useFilterDraft';
import { actionIcons } from '#/components/people-office/icons';
import ElDialog from '#/components/people-office/PeopleOfficeDialog';
import ListTable from '#/components/dense-table/ListTable';
import { useListPageSize } from '#/components/dense-table/useListPageSize';

import DepartmentFilter from '#/components/department-filter/DepartmentFilter.vue';
import { useDepartmentFilter } from '#/components/department-filter/useDepartmentFilter';

import ElTableColumn from '#/components/dense-table/DenseColumn.vue';
import {
  computed,
  onActivated,
  onMounted,
  onBeforeUnmount,
  ref,
  watch,
} from 'vue';
import { useRouter } from 'vue-router';
import {
  ElAlert,
  ElButton,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPopover,
  ElSelect,
  ElTag,
  ElTooltip,
} from 'element-plus';
import { hrApi, hrModules, type HrRow } from '#/api/hr';
import { oaApi, type OaContext } from '#/api/oa';
import { requestClient } from '#/api/request';
import RbacPage from '../rbac/RbacPage.vue';
import { downloadXlsx } from './xlsx';
import TrainingParticipants from './TrainingParticipants.vue';
import TrainingSchedule from './TrainingSchedule.vue';
import TrainingMaterials from './TrainingMaterials.vue';
import { trainingDuration, formatTrainingDuration } from './training-time';
import {
  trainingStatus,
  matchesTrainingStatus,
  isTrainingArchived,
} from './training-status';
import type {
  TrainingPerson as Person,
  TrainingEmployee as EmployeeOption,
} from './training-participants';

const props = defineProps<{ mode: 'plan' | 'people' | 'result' }>();
const router = useRouter();
const pageInfo = computed(
  () =>
    ({
      plan: {
        title: '培训计划',
        description: '制定课程计划，安排讲师、时间、地点与培训目标。',
        action: '编辑计划',
      },
      people: {
        title: '参训与出勤',
        description: '维护参训名单，登记出勤；已结束但未归档的培训可继续补录。',
        action: '登记出勤',
      },
      result: {
        title: '培训归档',
        description: '核对出勤与考试结果，填写培训总结并归档。',
        action: '编辑归档',
      },
    })[props.mode],
);
const labels = computed<Record<string, string>>(() => ({
  planned: props.mode === 'plan' ? '已计划' : '未开始',
  ongoing: '进行中',
  ended: '已结束',
  archived: '已归档',
  unarchived: '未归档',
  cancelled: '已取消',
}));
const now = ref(Date.now());
const rowStatus = (row: HrRow) => trainingStatus(row, now.value);
let statusTimer: ReturnType<typeof setInterval> | undefined;
const attendance: Record<string, string> = {
  pending: '待登记',
  present: '已出勤',
  absent: '缺席',
  leave: '请假',
};
const rows = ref<HrRow[]>([]);
const context = ref<OaContext>();
const loading = ref(false),
  saving = ref(false),
  exporting = ref(false),
  failure = ref('');
const query = ref(''),
  status = ref(''),
  page = ref(1);
const pageSize = useListPageSize();
const archiveMenuOpen = ref(false);
const endedSelected = computed(() =>
  ['ended', 'archived', 'unarchived'].includes(status.value),
);
function selectStatus(value: string) {
  status.value = value;
  resetPage();
  archiveMenuOpen.value = false;
}
const editorOpen = ref(false);
const current = ref<HrRow>();
const currentStage = computed(() =>
  current.value ? rowStatus(current.value) : 'planned',
);
const showPlanEditor = computed(
  () => props.mode === 'plan' && currentStage.value === 'planned',
);
const detailOnly = ref(false);
const archiveEditor = computed(
  () =>
    props.mode === 'people' &&
    !!current.value &&
    rowStatus(current.value) === 'ended' &&
    !isTrainingArchived(current.value),
);
const showOutcome = computed(
  () => props.mode === 'result' || currentStage.value === 'ended',
);
function actionLabel(row: HrRow) {
  if (isTrainingArchived(row)) return '查看详情';
  if (props.mode === 'plan' && rowStatus(row) !== 'planned') return '查看详情';
  if (props.mode === 'people') {
    if (
      rowStatus(row) === 'planned' ||
      !(rowStatus(row) === 'ended'
        ? row._access.writable.some((key) =>
            ['participants', 'summary', 'status'].includes(key),
          )
        : row._access.writable.includes('participants'))
    )
      return '查看详情';
    return rowStatus(row) === 'ended' ? '编辑归档' : '登记出勤';
  }
  return pageInfo.value.action;
}
const form = ref<Record<string, any>>({});
const people = ref<Person[]>([]);
const materialsEditor = ref<InstanceType<typeof TrainingMaterials>>();
const examPapers = ref<{ id: string; name: string; questionCount: number }[]>(
  [],
);
const papersLoading = ref(false);
const papersError = ref('');
async function loadExamPapers() {
  if (!canWrite('examConfig')) return;
  papersLoading.value = true;
  papersError.value = '';
  try {
    examPapers.value = (
      await requestClient.get<{ items: typeof examPapers.value }>(
        '/oa/hr/training/exam-options',
      )
    ).items;
  } catch {
    papersError.value = '试卷加载失败，请重试';
  } finally {
    papersLoading.value = false;
  }
}
const examDeadline = computed(() => {
  const end = Date.parse(form.value.endAt);
  return Number.isFinite(end)
    ? new Date(
        end + (form.value.examConfig?.windowHours || 72) * 3600_000,
      ).toLocaleString('zh-CN', { hour12: false })
    : '待设置培训时间';
});
function rowMaterials(row: HrRow) {
  if (
    (row._access && row._access.fields.materials !== 'full') ||
    !row.materials
  )
    return [];
  try {
    const files = JSON.parse(row.materials);
    return Array.isArray(files) ? files : [];
  } catch {
    return [];
  }
}
const materialsVisible = computed(() =>
  current.value
    ? current.value._access.fields.materials === 'full'
    : canWrite('materials'),
);
const initialMaterials = computed(() => {
  if (!materialsVisible.value || !current.value?.materials) return [];
  try {
    const files = JSON.parse(current.value.materials);
    return Array.isArray(files) ? files : [];
  } catch {
    return [];
  }
});
const employeeOptions = ref<EmployeeOption[]>([]);
const optionsError = ref('');
const optionsLoading = ref(false);
const canManagePeople = computed(
  () =>
    canWrite('participants') &&
    (!current.value || roster(current.value) !== null),
);
async function loadEmployeeOptions() {
  optionsLoading.value = true;
  optionsError.value = '';
  try {
    employeeOptions.value = (
      await requestClient.get<{ employees: EmployeeOption[] }>(
        '/oa/hr/training/options',
      )
    ).employees;
  } catch {
    employeeOptions.value = [];
    optionsError.value = '员工选项加载失败，请重试。';
  } finally {
    optionsLoading.value = false;
  }
}
const fields = hrModules.training!.fields;
const writable = computed(
  () =>
    current.value?._access.writable ??
    context.value?.create.oa_training?.writable ??
    [],
);
const canWrite = (key: string) =>
  !detailOnly.value &&
  (props.mode !== 'plan' || showPlanEditor.value) &&
  (!current.value || !isTrainingArchived(current.value)) &&
  writable.value.includes(key);
const canSee = (key: string) =>
  !current.value || Object.hasOwn(current.value, key);
const canCreate = computed(
  () =>
    context.value?.create.oa_training?.allowed &&
    ['name', 'trainer', 'startAt', 'endAt'].every((key) =>
      context.value?.create.oa_training?.writable.includes(key),
    ),
);
function roster(row: HrRow): Person[] | null {
  if (!Object.hasOwn(row, 'participants')) return null;
  if (!row.participants) return [];
  try {
    const value = JSON.parse(row.participants);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
const filtered = computed(() =>
  rows.value.filter(
    (row) =>
      matchesTrainingStatus(
        rowStatus(row),
        status.value,
        isTrainingArchived(row),
      ) &&
      matchesDepartment(row.deptId) &&
      [row.name, row.trainer, row.location].some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(query.value.trim().toLowerCase()),
      ),
  ),
);
const tableTotal = ref(0);
watch(tableTotal, (length) => {
  page.value = Math.min(page.value, Math.max(1, Math.ceil(length / pageSize.value)));
});
const { department, departments, includeChildren, matches: matchesDepartment } = useDepartmentFilter(computed(() => context.value?.depts ?? []));
const counts = computed(() =>
  Object.fromEntries(
    Object.keys(labels.value).map((key) => [
      key,
      rows.value.filter((row) =>
        matchesTrainingStatus(rowStatus(row), key, isTrainingArchived(row)),
      ).length,
    ]),
  ),
);
function date(value: unknown) {
  if (!value) return '未设置';
  const d = new Date(String(value));
  return Number.isNaN(d.getTime())
    ? '不可用'
    : d.toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
}
function resetPage() {
  page.value = 1;
}
async function refresh() {
  now.value = Date.now();
  loading.value = true;
  failure.value = '';
  try {
    context.value = await oaApi.context();
    const all: HrRow[] = [];
    for (let p = 1; ; p++) {
      const batch = await hrApi.list('training', { page: p });
      all.push(...batch.items);
      if (all.length >= batch.total || !batch.items.length) break;
    }
    rows.value = all;
    page.value = Math.min(
      page.value,
      Math.max(1, Math.ceil(filtered.value.length / 10)),
    );
  } catch {
    failure.value = '培训数据加载失败，请重试。';
    rows.value = [];
  } finally {
    loading.value = false;
  }
}
function open(row?: HrRow) {
  current.value = row;
  detailOnly.value =
    !!row &&
    (isTrainingArchived(row) ||
      (props.mode !== 'result' && actionLabel(row) === '查看详情'));
  form.value = row
    ? { ...row }
    : {
        name: '',
        trainer: '',
        startAt: '',
        endAt: '',
        location: '',
        objective: '',
        assessmentType: 'none',
        summary: '',
        status: 'planned',
      };
  people.value = row
    ? (roster(row) ?? []).map((person) => ({ ...person }))
    : [];
  form.value.examConfig = row?.examConfig
    ? JSON.parse(JSON.stringify(row.examConfig))
    : { paperId: '', durationMinutes: 60, passScore: 60, windowHours: 72 };
  if (showPlanEditor.value) void loadExamPapers();
  editorOpen.value = true;
  // Archived courses and assessment views also need employee numbers.
  if (canManagePeople.value || people.value.some((person) => person.employeeId))
    void loadEmployeeOptions();
}
async function save(archive = false) {
  if (saving.value) return;
  if (detailOnly.value) return;
  if (props.mode === 'plan' && !showPlanEditor.value) return;
  const payload: Record<string, any> = {};
  if (showPlanEditor.value && canWrite('examConfig')) {
    if (
      form.value.assessmentType === 'exam' &&
      !form.value.examConfig?.paperId &&
      !current.value?._linkedExam
    )
      return void ElMessage.warning('请选择关联的已发布试卷');
    if (
      form.value.assessmentType === 'exam' &&
      !form.value.examConfig?.paperId &&
      current.value?._linkedExam
    ) {
      // Existing independently scheduled exams retain their original arrangement.
    } else
      payload.examConfig =
        form.value.assessmentType === 'exam'
          ? { ...form.value.examConfig }
          : null;
  }
  if (current.value) payload.revision = current.value._revision;
  for (const key of props.mode === 'plan'
    ? [
        'name',
        'trainer',
        'startAt',
        'endAt',
        'location',
        'objective',
        'assessmentType',
      ]
    : showOutcome.value
      ? ['summary']
      : []) {
    if (canWrite(key) && (!current.value || canSee(key)))
      payload[key] = form.value[key] ?? '';
  }
  if (
    canWrite('participants') &&
    (!current.value || roster(current.value) !== null)
  ) {
    if (people.value.some((p) => !p.name.trim()))
      return void ElMessage.warning('请填写参训人员姓名');
    payload.participants = JSON.stringify(
      people.value.map((person) => ({
        ...person,
        score: person.score ?? null,
      })),
    );
  }
  if (
    ['name', 'trainer', 'startAt', 'endAt'].some(
      (key) => key in payload && !payload[key],
    )
  )
    return void ElMessage.warning('请补全课程名称、讲师和起止时间');
  if (
    form.value.startAt &&
    form.value.endAt &&
    trainingDuration(form.value.startAt, form.value.endAt) === null
  )
    return void ElMessage.warning('结束时间必须晚于开始时间');
  if (archive) {
    if (
      !current.value ||
      rowStatus(current.value) !== 'ended' ||
      !canWrite('status')
    )
      return;
    if (
      !people.value.length ||
      people.value.some((person) => person.attendance === 'pending')
    )
      return void ElMessage.warning('请先完成所有参训人员的出勤登记');
    if (!String(form.value.summary || '').trim())
      return void ElMessage.warning('请先填写培训总结');
    try {
      await ElMessageBox.confirm(
        '保存本次出勤、成绩和总结并归档？归档后不可修改。',
        '保存并归档',
        {
          type: 'info',
          confirmButtonText: '确认归档',
          cancelButtonText: '取消',
        },
      );
    } catch {
      return;
    }
    payload.status = 'completed';
  }
  saving.value = true;
  try {
    if (props.mode === 'plan' && canWrite('materials') && materialsEditor.value)
      payload.materials = await materialsEditor.value.payload();
    await hrApi.save('training', current.value?.id ?? '', payload);
    materialsEditor.value?.markSaved();
    ElMessage.success(archive ? '培训已保存并归档' : '培训内容已保存');
    editorOpen.value = false;
    await refresh();
  } catch {
    /* request client displays server validation */
  } finally {
    saving.value = false;
  }
}
async function cancelPlan(row: HrRow) {
  if (saving.value) return;
  try { await ElMessageBox.confirm('取消这场尚未开始的培训及其尚无答卷的关联考试？记录会保留供查询。', '取消培训', {type:'warning',confirmButtonText:'确认取消',cancelButtonText:'返回'}); } catch { return; }
  saving.value = true;
  try { await hrApi.save('training',row.id,{operation:'cancel',revision:row._revision});ElMessage.success('培训已取消');await refresh(); }
  finally { saving.value = false; }
}
async function startEarly(row: HrRow) {
  if (saving.value) return;
  try {
    await ElMessageBox.confirm(
      '确认提前开始这场培训？将记录当前实际开始时间，并开放出勤登记，计划结束时间保持不变。',
      '提前开始',
      { type: 'info', confirmButtonText: '确认开始', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }
  saving.value = true;
  try {
    await hrApi.save('training', row.id, {
      operation: 'start-early',
      revision: row._revision,
    });
    ElMessage.success('培训已提前开始，可以登记出勤');
    await refresh();
    const updated = rows.value.find((item) => item.id === row.id);
    if (updated) open(updated);
  } catch {
    /* request client displays server validation */
  } finally {
    saving.value = false;
  }
}
async function advance(row: HrRow) {
  try {
    await ElMessageBox.confirm(
      '确认归档这场培训？请先保存出勤记录和培训总结，归档后不可修改。',
      '归档培训',
      { type: 'info', confirmButtonText: '确认', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }
  saving.value = true;
  try {
    await hrApi.save('training', row.id, {
      status: 'completed',
      revision: row._revision,
    });
    ElMessage.success('培训已归档');
    await refresh();
  } catch {
    /* request client displays server validation */
  } finally {
    saving.value = false;
  }
}
async function exportRows() {
  exporting.value = true;
  try {
    const exported = await hrApi.export('training', {
      q: query.value.trim(),
    });
    const selected = exported.filter(
      (row) =>
        matchesTrainingStatus(
          rowStatus(row),
          status.value,
          isTrainingArchived(row),
        ) &&
        matchesDepartment(row.deptId) &&
        [row.name, row.trainer, row.location].some((value) =>
          String(value ?? '')
            .toLowerCase()
            .includes(query.value.trim().toLowerCase()),
        ),
    );
    if (props.mode !== 'plan') {
      downloadXlsx(
        pageInfo.value.title,
        pageInfo.value.title,
        props.mode === 'people'
          ? ['课程名称', '姓名', '部门', '出勤']
          : ['课程名称', '姓名', '部门', '成绩', '培训总结'],
        selected.flatMap((row) =>
          (roster(row) ?? []).map((person) =>
            props.mode === 'people'
              ? [
                  row.name ?? '',
                  person.name,
                  person.department,
                  attendance[person.attendance] ?? '',
                ]
              : [
                  row.name ?? '',
                  person.name,
                  person.department,
                  row.assessmentType === 'exam'
                    ? (row._examScores?.[person.employeeId || ''] ?? '')
                    : '',
                  row.summary ?? '',
                ],
          ),
        ),
      );
      return;
    }
    downloadXlsx(
      '培训计划',
      '培训计划',
      [
        '课程名称',
        '部门',
        '讲师',
        '开始时间',
        '结束时间',
        '状态',
        '归档状态',
        '地点',
        '培训目标',
        '培训资料',
        '培训总结',
      ],
      selected.map((row) => [
        row.name ?? '',
        row.deptId ?? '',
        row.trainer ?? '',
        row.startAt ?? '',
        row.endAt ?? '',
        labels.value[rowStatus(row)] ?? '',
        rowStatus(row) === 'ended'
          ? isTrainingArchived(row)
            ? '已归档'
            : '未归档'
          : '',
        row.location ?? '',
        row.objective ?? '',
        rowMaterials(row)
          .map((file) => file.name)
          .join('；'),
        row.summary ?? '',
      ]),
    );
  } catch {
    /* request client displays server error */
  } finally {
    exporting.value = false;
  }
}
onMounted(() => {
  void refresh();
  statusTimer = setInterval(() => {
    now.value = Date.now();
  }, 1000);
});
onBeforeUnmount(() => clearInterval(statusTimer));
onActivated(() => {
  now.value = Date.now();
  if (!loading.value) void refresh();
});
const { draft: filterDraft, apply: applyFilterDraft, reset: resetFilterDraft } = useFilterDraft({ query, department, includeChildren });
</script>

<template>
  <RbacPage
    class="training-page"
    :title="pageInfo.title"
    :description="pageInfo.description"
    :loading="loading"
    :error="failure"
    @refresh="refresh"
  >
    <template #actions>
      <ElButton :icon="actionIcons.download"
        v-if="rows.some((row) => row._access.canExport)"
        :loading="exporting"
        @click="exportRows"
        >导出{{ pageInfo.title }}</ElButton
      >
      <ElButton
        v-if="mode === 'plan' && canCreate"
        type="primary"
        @click="open()"
        >＋ 制定培训计划</ElButton
      >
    </template>
    <section class="plans">
      <div class="training-toolbar">

        <div class="status-tabs" role="group" aria-label="筛选培训状态">
          <button
            type="button"
            :aria-pressed="!status"
            :class="{ selected: !status }"
            @click="selectStatus('')"
          >
            全部 <span>{{ rows.length }}</span></button
          ><button
            v-for="key in ['planned', 'ongoing']"
            :key="key"
            type="button"
            :aria-pressed="status === key"
            :class="{ selected: status === key }"
            @click="selectStatus(key)"
          >
            {{ labels[key] }} <span>{{ counts[key] }}</span>
          </button>
          <ElPopover
            v-model:visible="archiveMenuOpen"
            trigger="click"
            placement="bottom-start"
            :width="200"
            :show-arrow="false"
            @show="
              status = 'ended';
              resetPage();
            "
          >
            <template #reference>
              <button
                type="button"
                :class="{ selected: endedSelected }"
                :aria-pressed="endedSelected"
                :aria-expanded="archiveMenuOpen"
                aria-haspopup="true"
                @click="
                  status = 'ended';
                  resetPage();
                "
              >
                已结束 <span>{{ counts.ended }}</span
                ><i
                  class="tab-chevron"
                  :class="{ expanded: archiveMenuOpen }"
                  aria-hidden="true"
                ></i>
              </button>
            </template>
            <div
              class="archive-filter-menu"
              role="group"
              aria-label="已结束培训归档筛选"
            >
              <button
                v-for="key in ['ended', 'archived', 'unarchived']"
                :key="key"
                type="button"
                :aria-pressed="status === key"
                :class="{ active: status === key }"
                @click="selectStatus(key)"
              >
                <span>{{ key === 'ended' ? '全部已结束' : labels[key] }}</span
                ><span class="archive-filter-count">{{ counts[key] }}</span>
              </button>
            </div>
          </ElPopover>
        </div>
      </div>
      <ListTable
        table-key="TrainingRecords-1"
        v-loading="loading"
        :data="filtered"
        v-model:page="page"
        v-model:page-size="pageSize"
        @column-sort="page = 1"
        @filtered-total="tableTotal = $event"
        row-key="id"
        style="width: 100%"
       @filters-apply="applyFilterDraft(); page = 1; refresh()" @filters-reset="query = ''; status = ''; department = ''; includeChildren = true; page = 1; refresh(); resetFilterDraft()">
<template #filter-prefix><ElInput data-filter-key="__keyword" :prefix-icon="actionIcons.search" @keyup.enter="applyFilterDraft(); page = 1; refresh()"
            v-model="filterDraft.query"
            clearable
            placeholder="搜索课程、讲师或地点"
            aria-label="搜索培训"

          />
<DepartmentFilter data-filter-key="deptId" v-model="filterDraft.department" v-model:include-children="filterDraft.includeChildren" :departments="departments"  />
<ElTag
            v-if="status === 'archived' || status === 'unarchived'"
            closable
            effect="plain"
            @close="selectStatus('ended')"
            >已结束 / {{ labels[status] }}</ElTag
          ></template>

        <ElTableColumn
          :sort-keys="['name', 'deptId', 'trainer']"
          label="课程 / 讲师"
          min-width="180"
          ><template #default="{ row }"
            ><button class="course-link" @click="open(row as HrRow)">
              {{ row.name || '名称不可见' }}
            </button>
            <div class="secondary">
              {{ row.deptId || '部门不可见' }} ·
              {{ row.trainer || '讲师不可见' }}
            </div></template
          ></ElTableColumn
        >
        <ElTableColumn
          :sort-keys="['startAt', 'endAt', 'location', '_actualStartedAt']" :filter-keys="['startAt', 'endAt', 'location']" filter-kind="text"
          label="培训安排"
          min-width="195"
          ><template #default="{ row }"
            ><span>{{ date(row.startAt) }} — {{ date(row.endAt) }}</span>
            <span
              v-if="trainingDuration(row.startAt, row.endAt) !== null"
              class="training-duration"
            >
              预计
              {{
                formatTrainingDuration(
                  trainingDuration(row.startAt, row.endAt)!,
                )
              }}
            </span>
            <div class="secondary">
              {{ row.location || '地点待安排' }}
            </div>
            <div v-if="row._actualStartedAt" class="secondary">
              实际开始 {{ date(row._actualStartedAt) }}
            </div></template
          ></ElTableColumn
        >
        <ElTableColumn
          :sort-keys="['objective']"
          v-if="mode === 'plan'"
          label="培训目标"
          min-width="190"
        >
          <template #default="{ row }">
            <ElTooltip
              v-if="row.objective"
              :content="row.objective"
              placement="top"
              :show-after="300"
              popper-class="training-objective-tooltip"
            >
              <div class="objective-preview" tabindex="0">
                {{ row.objective }}
              </div>
            </ElTooltip>
            <span v-else class="secondary">{{
              row._access.fields.objective === 'full'
                ? '未填写目标'
                : '无查看权限'
            }}</span>
          </template>
        </ElTableColumn>
        <ElTableColumn
          v-if="mode === 'plan'"
          :sort-value="
            (row) =>
              rowMaterials(row as HrRow)
                .map((file: any) => file.name)
                .join(' ')
          "
          label="培训资料"
          min-width="200"
        >
          <template #default="{ row }">
            <TrainingMaterials
              v-if="row._access.fields.materials === 'full'"
              :preview-count="1" compact
              :initial="rowMaterials(row as HrRow)"
              :training-id="row.id"
              :editable="false"
              :busy="false"
            />
            <span v-else class="secondary">无查看权限</span>
          </template>
        </ElTableColumn>
        <ElTableColumn
          v-if="mode !== 'result'"
          :sort-value="
            (row) =>
              `${roster(row as HrRow)?.length ?? 0} / ${roster(row as HrRow)?.filter((p) => p.attendance === 'present').length ?? 0}`
          "
          label="参训 / 出勤"
          width="110"
          ><template #default="{ row }"
            ><span v-if="roster(row as HrRow) !== null"
              >{{ roster(row as HrRow)?.length }} 人 /
              {{
                roster(row as HrRow)?.filter(
                  (p: Person) => p.attendance === 'present',
                ).length
              }}
              人</span
            ><span v-else>—</span></template
          ></ElTableColumn
        >
        <ElTableColumn
          :sort-value="(row) => labels[rowStatus(row as HrRow)]"
          label="进度"
          width="90"
          ><template #default="{ row }"
            ><ElTag
              :type="
                rowStatus(row as HrRow) === 'ended'
                  ? 'success'
                  : rowStatus(row as HrRow) === 'ongoing'
                    ? 'warning'
                    : 'info'
              "
              >{{ labels[rowStatus(row as HrRow)] || '不可见' }}</ElTag
            >
          </template></ElTableColumn
        >
        <ElTableColumn
          v-if="!['planned', 'ongoing'].includes(status)"
          :sort-value="
            (row) =>
              rowStatus(row as HrRow) === 'ended'
                ? isTrainingArchived(row as HrRow)
                  ? '已归档'
                  : '未归档'
                : '—'
          "
          label="是否归档"
          width="100"
        >
          <template #default="{ row }">
            <ElTag
              v-if="rowStatus(row as HrRow) === 'ended'"
              :type="isTrainingArchived(row as HrRow) ? 'success' : 'warning'"
              effect="light"
              >{{
                isTrainingArchived(row as HrRow) ? '已归档' : '未归档'
              }}</ElTag
            >
            <span
              v-else
              class="secondary"
              :title="
                rowStatus(row as HrRow) ? '培训结束后可归档' : '无查看权限'
              "
              >—</span
            >
          </template>
        </ElTableColumn>
        <ElTableColumn
          label="操作"
          :width="mode === 'plan' ? 200 : 220"
          fixed="right"
          ><template #default="{ row }">
            <ElButton :icon="actionLabel(row as HrRow) === '查看详情' ? actionIcons.view : actionIcons.edit" link type="primary" @click="open(row as HrRow)">{{
              actionLabel(row as HrRow)
            }}</ElButton>
            <ElButton v-if="mode === 'plan' && rowStatus(row as HrRow) === 'planned' && row._access.writable.includes('status')" link type="danger" :disabled="saving" @click="cancelPlan(row as HrRow)">取消培训</ElButton>
            <ElButton
              v-if="
                mode === 'people' &&
                rowStatus(row as HrRow) === 'planned' &&
                row._access.writable.includes('status')
              "
              link
              type="primary"
              :disabled="saving"
              @click="startEarly(row as HrRow)"
              >提前开始</ElButton
            >
            <ElButton
              v-if="
                row._access.writable.includes('status') &&
                mode === 'result' &&
                rowStatus(row as HrRow) === 'ended' &&
                !isTrainingArchived(row as HrRow)
              "
              link
              type="primary"
              :disabled="saving"
              @click="advance(row as HrRow)"
              >归档培训</ElButton
            >
          </template></ElTableColumn
        >
        <template #empty
          ><ElEmpty description="暂无符合条件的培训计划" :image-size="70"
        /></template>
      </ListTable>

    </section>
    <template #dialogs>
      <ElDialog :read-only="!!current && !writable.some(canWrite) && !saving"
        v-model="editorOpen"
        :title="current ? form.name || '培训详情' : '制定培训计划'"
        width="min(960px, 95vw)"
        class="training-editor"
        top="5vh"

        :close-on-press-escape="!saving"
        :show-close="!saving"
      >
        <div>
          <section v-if="!showPlanEditor" class="training-detail">
            <div v-if="canSee('trainer')">
              <span>讲师</span>{{ form.trainer || '未设置' }}
            </div>
            <div v-if="canSee('assessmentType')">
              <span>考核方式</span
              >{{ form.assessmentType === 'exam' ? '需要考试' : '无需考试' }}
            </div>
            <div v-if="canSee('examConfig') && form._linkedExam" class="wide">
              <span>关联试卷</span>{{ form._linkedExam.paperName }}
            </div>
            <div v-if="canSee('examConfig') && form._linkedExam" class="wide">
              <span>考试时间</span>{{ date(form._linkedExam.startAt) }} —
              {{ date(form._linkedExam.endAt) }} · 限时
              {{ form._linkedExam.durationMinutes }} 分钟 ·
              {{ form._linkedExam.passScore }} 分及格
            </div>
            <div v-if="canSee('location')">
              <span>培训地点</span>{{ form.location || '待安排' }}
            </div>
            <div v-if="canSee('startAt') || canSee('endAt')" class="wide">
              <span>计划时间</span>{{ date(form.startAt) }} —
              {{ date(form.endAt) }}
            </div>
            <div v-if="form._actualStartedAt" class="wide">
              <span>实际开始</span>{{ date(form._actualStartedAt) }}
            </div>
            <div v-if="canSee('objective')" class="wide">
              <span>培训目标</span>{{ form.objective || '未填写' }}
            </div>
            <div v-if="current && currentStage" class="wide">
              <span>培训进度</span>{{ labels[currentStage]
              }}<template v-if="currentStage === 'ended'">
                ·
                {{
                  isTrainingArchived(current) ? '已归档' : '未归档'
                }}</template
              >
            </div>
          </section>
          <section v-if="showPlanEditor">
            <ElForm label-position="top" class="plan-form">
              <template v-for="key in ['name', 'trainer']" :key="key">
                <ElFormItem
                  v-if="canSee(key)"
                  :label="fields[key]?.label"
                  required
                >
                  <ElInput
                    v-model="form[key]"
                    :disabled="!canWrite(key)"
                    :maxlength="200"
                  />
                </ElFormItem>
              </template>
              <TrainingSchedule
                v-if="editorOpen && (canSee('startAt') || canSee('endAt'))"
                class="wide"
                v-model:start-at="form.startAt"
                v-model:end-at="form.endAt"
                :show-start="canSee('startAt')"
                :show-end="canSee('endAt')"
                :can-edit-start="canWrite('startAt')"
                :can-edit-end="canWrite('endAt')"
              />
              <template v-for="key in ['location', 'objective']" :key="key">
                <ElFormItem
                  v-if="canSee(key)"
                  :label="fields[key]?.label"
                  class="wide"
                >
                  <ElInput
                    v-model="form[key]"
                    :disabled="!canWrite(key)"
                    :type="key === 'objective' ? 'textarea' : 'text'"
                    :rows="3"
                    :maxlength="key === 'objective' ? 2000 : 200"
                  />
                </ElFormItem>
              </template>
              <ElFormItem
                v-if="canSee('assessmentType')"
                label="考核方式"
                required
                class="wide"
                ><ElSelect
                  v-model="form.assessmentType"
                  :disabled="!canWrite('assessmentType')"
                  ><ElOption value="none" label="无需考试" /><ElOption
                    value="exam"
                    label="需要考试" /></ElSelect
              ></ElFormItem>
              <template
                v-if="form.assessmentType === 'exam' && canSee('examConfig')"
              >
                <ElFormItem label="关联试卷" required class="wide">
                  <ElSelect
                    v-model="form.examConfig.paperId"
                    filterable
                    :loading="papersLoading"
                    :disabled="
                      !canWrite('examConfig') ||
                      current?._linkedExam?.source === 'manual'
                    "
                    placeholder="选择已发布试卷"
                    style="width: 100%"
                  >
                    <ElOption
                      v-for="paper in examPapers"
                      :key="paper.id"
                      :value="paper.id"
                      :label="`${paper.name}（${paper.questionCount} 题 / 100 分）`"
                    />
                  </ElSelect>
                  <div v-if="papersError" class="secondary">
                    {{ papersError }}
                    <ElButton link type="primary" @click="loadExamPapers"
                      >重试</ElButton
                    >
                  </div>
                  <div
                    v-if="current?._linkedExam?.source === 'manual'"
                    class="secondary"
                  >
                    已关联：{{
                      current._linkedExam.paperName
                    }}（在考试安排中维护）
                  </div>
                </ElFormItem>
                <template v-if="current?._linkedExam?.source !== 'manual'">
                  <ElFormItem label="答题限时（分钟）" required
                    ><ElInputNumber
                      v-model="form.examConfig.durationMinutes"
                      :min="1"
                      :max="480"
                      :disabled="!canWrite('examConfig')"
                  /></ElFormItem>
                  <ElFormItem label="及格分数" required
                    ><ElInputNumber
                      v-model="form.examConfig.passScore"
                      :min="0"
                      :max="100"
                      :disabled="!canWrite('examConfig')"
                  /></ElFormItem>
                  <ElFormItem label="培训结束后多久内完成（小时）" required
                    ><ElInputNumber
                      v-model="form.examConfig.windowHours"
                      :min="1"
                      :max="720"
                      :disabled="!canWrite('examConfig')"
                  /></ElFormItem>
                  <ElFormItem label="考试截止时间"
                    ><span>{{ examDeadline }}</span></ElFormItem
                  >
                  <div class="wide secondary">
                    培训结束后自动开放考试并发送站内提醒，参训人员需关联可用登录账号。
                  </div>
                </template>
              </template>
            </ElForm>
          </section>
          <TrainingMaterials
            v-if="editorOpen && materialsVisible"
            ref="materialsEditor"
            :initial="initialMaterials"
            :training-id="current?.id"
            :editable="mode === 'plan' && canWrite('materials')"
            :busy="saving"
          />
          <ElAlert
            v-if="current && roster(current) === null"
            title="参训名单不可见，或数据格式不可用。"
            type="info"
            :closable="false"
          />
          <TrainingParticipants
            v-else-if="editorOpen"
            v-model="people"
            :employees="employeeOptions"
            :departments="context?.depts ?? []"
            :mode="mode"
            :show-scores="showOutcome && form.assessmentType === 'exam'"
            :scores-readonly="true"
            :exam-scores="current?._examScores || {}"
            :selectable="showPlanEditor"
            :editable="canManagePeople"
            :loading="optionsLoading"
            :error="optionsError"
            @retry="loadEmployeeOptions"
          />
          <section v-if="showOutcome">
            <ElButton
              v-if="
                form.assessmentType !== 'exam' &&
                current &&
                currentStage === 'ended'
              "
              class="report-entry"
              @click="
                editorOpen = false;
                router.push({
                  path: '/oa/training-reports',
                  query: { trainingId: current.id },
                });
              "
              >查看学习报告</ElButton
            >
            <ElForm label-position="top"
              ><ElFormItem v-if="canSee('summary')" label="培训总结"
                ><ElInput
                  v-if="canWrite('summary')"
                  v-model="form.summary"
                  type="textarea"
                  :rows="6"
                  maxlength="2000"
                  show-word-limit
                  :disabled="!canWrite('summary')"
                  placeholder="记录培训目标达成情况、学员反馈与后续改进事项"
                />
                <div v-else class="training-summary">
                  {{ form.summary || '暂无培训总结' }}
                </div></ElFormItem
              ><ElFormItem
                v-if="
                  canSee('score') && form.score !== '' && form.score != null
                "
                label="历史成绩"
                >{{ form.score }}</ElFormItem
              ></ElForm
            >
          </section>
        </div>
        <template #footer
          ><ElButton :disabled="saving" @click="editorOpen = false"
            >关闭</ElButton
          ><ElButton :icon="actionIcons.save"
            v-if="
              (mode === 'plan'
                ? [
                    'name',
                    'trainer',
                    'startAt',
                    'endAt',
                    'location',
                    'objective',
                    'assessmentType',
                    'participants',
                    'materials',
                  ]
                : !showOutcome
                  ? ['participants']
                  : ['participants', 'summary']
              ).some((key) => canWrite(key))
            "
            :type="archiveEditor ? 'default' : 'primary'"
            :loading="saving"
            @click="save()"
            >保存{{ current ? '变更' : '计划' }}</ElButton
          ><ElButton :icon="actionIcons.save"
            v-if="archiveEditor && canWrite('status')"
            type="primary"
            :loading="saving"
            @click="save(true)"
            >保存并归档</ElButton
          ></template
        >
      </ElDialog>
    </template>
  </RbacPage>
</template>

<style scoped>
.report-entry {
  margin-bottom: 18px;
}
.training-detail {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 24px;
  padding: 16px;
  margin-bottom: 20px;
  border-radius: 8px;
  background: var(--el-fill-color-light);
  font-size: 14px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.training-summary {
  width: 100%;
  padding: 12px 16px;
  background: var(--el-fill-color-light);
  border-radius: 8px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--el-text-color-regular);
  line-height: 1.7;
}
.training-detail > div > span {
  display: inline-block;
  min-width: 72px;
  margin-right: 12px;
  color: var(--el-text-color-secondary);
}
.archive-filter-menu {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.archive-filter-menu button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  padding: 9px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 13px;
  color: var(--el-text-color-regular);
  cursor: pointer;
}
.archive-filter-menu button:hover,
.archive-filter-menu button.active {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.archive-filter-menu button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.archive-filter-menu button:first-child {
  margin-bottom: 4px;
}
.archive-filter-count {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.tab-chevron {
  width: 6px;
  height: 6px;
  margin: -3px 1px 0 3px;
  border-right: 1.5px solid currentColor;
  border-bottom: 1.5px solid currentColor;
  transform: rotate(45deg);
  transition: transform 0.15s;
}
.tab-chevron.expanded {
  margin-top: 3px;
  transform: rotate(225deg);
}
.objective-preview {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.7;
}
:global(.training-objective-tooltip) {
  max-width: min(420px, 80vw);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.training-duration {
  display: inline-block;
  white-space: nowrap;
  margin-left: 8px;
  color: var(--el-color-primary);
  font-size: 12px;
  margin-top: 3px;
}
:global(.training-editor) {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  margin-bottom: 0;
}
:global(.training-editor .el-dialog__body) {
  min-height: 0;
  overflow: auto;
}
:global(.training-editor .el-dialog__footer) {
  flex-shrink: 0;
  border-top: 1px solid var(--el-border-color-light);
  padding-top: 16px;
}
.training-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 12px;
}
.training-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex: 1 1 420px;
  min-width: 0;
}
.training-filters .el-input {
  width: 260px;
  max-width: 100%;
}
.training-filters .el-select {
  width: 160px;
}
.status-tabs {
  display: inline-flex;
  max-width: 100%;
  gap: 2px;
  padding: 2px;
  overflow-x: auto;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 9px;
  background: var(--el-fill-color-light);
  vertical-align: top;
}
.status-tabs button {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 28px;
  padding: 3px 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--el-text-color-regular);
  font-family: inherit;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.15s,
    color 0.15s,
    box-shadow 0.15s;
}
.status-tabs button:hover {
  color: var(--el-color-primary);
  background: var(--el-fill-color-blank);
}
.status-tabs button:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}
.status-tabs .selected {
  color: var(--el-color-primary);
  background: var(--el-fill-color-blank);
  border-color: var(--el-border-color-lighter);
  box-shadow: var(--el-box-shadow-lighter);
  font-weight: 500;
}
.status-tabs span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  background: var(--el-fill-color);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
.status-tabs .selected span {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.secondary {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.8;
}
.course-link {
  color: var(--el-color-primary);
  text-align: left;
}
.plan-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 20px;
}
.wide {
  grid-column: 1 / -1;
}
@media (max-width: 700px) {
  .plan-form {
    display: block;
  }
}
</style>
