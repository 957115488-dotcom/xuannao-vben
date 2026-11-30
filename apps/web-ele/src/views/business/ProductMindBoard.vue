<script setup lang="ts">
import {
  computed,
  ref,
  watch,
  onMounted,
  onBeforeUnmount,
  nextTick,
} from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { ElButton, ElMessage, ElMessageBox } from 'element-plus';
import { businessApi, type BusinessRow, type BusinessContext } from '#/api/business';
import { confirmDiscard } from './confirm-discard';
const props = withDefaults(defineProps<{ row: BusinessRow; context?:BusinessContext; nodeDetails?:boolean }>(),{nodeDetails:true});
const emit = defineEmits<{
  saved: [row: BusinessRow];
  dirty: [value: boolean];
}>();
type Node = {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  parent: string;
  description?: string;
};
const inspectorOpen = ref(false),
  expanded = ref(false);
const editingId = ref('');
async function rename() {
  if (!active.value || !editable.value) return;
  editingId.value = active.value.id;
  await nextTick();
  const input = canvas.value?.querySelector<HTMLTextAreaElement>('.node textarea');
  input?.focus();
  input?.select();
}
const canvasHeight = ref(440);
const filename = '产品路线图白板.v1.txt';
const nodes = ref<Node[]>([]),
  selected = ref(''),
  snapshot = ref('[]'),
  loading = ref(false),
  saving = ref(false),
  failed = ref(false);
const current = ref(props.row),
  zoom = ref(1),
  pan = ref({ x: 40, y: 80 });
const undo = ref<string[]>([]),
  redo = ref<string[]>([]);
const editable = computed(
  () =>
    !loading.value &&
    !saving.value &&
    !failed.value &&
    current.value._access.writable.includes('files') &&
    Array.isArray(current.value.files),
);
const serialized = computed(() => JSON.stringify(nodes.value));
const dirty = computed(
  () => serialized.value !== snapshot.value && !loading.value,
);
watch(dirty, (value) => emit('dirty', value));
const active = computed(() => nodes.value.find((n) => n.id === selected.value));
watch(selected,id=>{inspectorOpen.value=!!id;});
const stageNode=computed(()=>!!active.value && !active.value.parent && (active.value.id==='root'||active.value.text===current.value.name));
const childNodes=computed(()=>nodes.value.filter(node=>node.parent===active.value?.id));
const parentNode=computed(()=>nodes.value.find(node=>node.id===active.value?.parent));
const stageInfo=computed(()=>{
  const row=current.value, context=props.context;
  return [
    ['状态',context?.statuses[row.status||'']||({draft:'草稿',pending:'待审批',approved:'已批准',cancelled:'已取消'} as Record<string,string>)[row.status||'']],
    ['所属产品',row.productId && context?.relations.productId?.find(item=>item.id===row.productId)?.name],
    ['规划周期',row.period],['负责人',row.assigneeId && context?.members.find(item=>item.id===row.assigneeId)?.name],
    ['优先级',row.priority],['计划开始',row.startDate],['目标完成',row.dueDate],
    ['业务目标',row.objective],['计划交付范围',row.scope],['里程碑与成功标准',row.criteria],['依赖与资源',row.dependencies],['备注',row.notes],
  ].filter(([,value])=>value!==undefined && value!==null && value!=='');
});
function selectNode(node:Node){selected.value=node.id;inspectorOpen.value=true;}
const colors = ['#2563eb', '#7c3aed', '#059669', '#d97706', '#dc2626'];
function remember() {
  undo.value.push(serialized.value);
  if (undo.value.length > 80) undo.value.shift();
  redo.value = [];
}
function history(back: boolean) {
  if (!editable.value) return;
  editingId.value = '';
  const from = back ? undo : redo,
    to = back ? redo : undo;
  while(from.value.at(-1)===serialized.value)from.value.pop();
  const value = from.value.pop();
  if (value) {
    to.value.push(serialized.value);
    nodes.value = JSON.parse(value);
  }
}
function add(child: boolean) {
  if (!editable.value || nodes.value.length >= 300) return;
  remember();
  const parent = child ? active.value : undefined;
  const node = {
    id: crypto.randomUUID(),
    text: child ? '新子主题' : '新主题',
    x: parent ? parent.x + 270 : 80 + (nodes.value.length % 5) * 40,
    y: parent
      ? parent.y +
        100 * nodes.value.filter((n) => n.parent === parent.id).length
      : 80 + nodes.value.length * 35,
    color: parent?.color || colors[nodes.value.length % colors.length]!,
    parent: parent?.id || '',
  };
  nodes.value.push(node);
  selected.value = node.id;
  void nextTick(() => { fit(); void rename(); });
}
function descendants(id: string): Set<string> {
  const result = new Set([id]);
  for (let i = 0; i < nodes.value.length; i++)
    for (const n of nodes.value) if (result.has(n.parent)) result.add(n.id);
  return result;
}
async function remove() {
  if (!active.value || !editable.value) return;
  const ids = descendants(active.value.id);
  try {
    await ElMessageBox.confirm(
      `删除选中主题及其 ${ids.size - 1} 个子主题？`,
      '删除主题',
      { type: 'warning' },
    );
    remember();
    nodes.value = nodes.value.filter((n) => !ids.has(n.id));
    selected.value = '';
  } catch {}
}
function changeParent(event: Event) {
  if (!active.value) return;
  remember();
  active.value.parent = (event.target as HTMLSelectElement).value;
}
const parents = computed(() =>
  active.value
    ? nodes.value.filter((n) => !descendants(active.value!.id).has(n.id))
    : [],
);
function fit() {
  if (!nodes.value.length) return;
  const box = canvas.value?.getBoundingClientRect();
  const minX = Math.min(...nodes.value.map((n) => n.x)),
    minY = Math.min(...nodes.value.map((n) => n.y));
  const width = Math.max(...nodes.value.map((n) => n.x)) + 220 - minX,
    height = Math.max(...nodes.value.map((n) => n.y)) + 64 - minY;
  zoom.value = Math.min(
    1.2,
    Math.max(
      0.2,
      Math.min(
        ((box?.width || 900) - 48) / width,
        ((box?.height || 500) - 48) / height,
      ),
    ),
  );
  pan.value = {
    x: ((box?.width || 900) - width * zoom.value) / 2 - minX * zoom.value,
    y: ((box?.height || 500) - height * zoom.value) / 2 - minY * zoom.value,
  };
}
const canvas = ref<HTMLElement>();
let drag:
  | {
      id?: string;
      x: number;
      y: number;
      originX: number;
      originY: number;
      changed: boolean;
    }
  | undefined;
function down(e: PointerEvent, node?: Node) {
  if (e.button !== 0) return;
  if(node && !editable.value){selectNode(node);return;}
  if ((e.target as HTMLElement).closest('textarea')) return;
  e.preventDefault();
  canvas.value?.focus({preventScroll:true});
  if (node) selectNode(node);
  else { editingId.value = ''; }
  drag = {
    id: node?.id,
    x: e.clientX,
    y: e.clientY,
    originX: node?.x ?? pan.value.x,
    originY: node?.y ?? pan.value.y,
    changed: false,
  };
}
function move(e: PointerEvent) {
  if (!drag) return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) < 3 && !drag.changed) return;
  if (!drag.changed) canvas.value?.setPointerCapture(e.pointerId);
  const n = nodes.value.find((n) => n.id === drag?.id);
  if (n) {
    if (!drag.changed) remember();
    n.x = Math.round(drag.originX + dx / zoom.value);
    n.y = Math.round(drag.originY + dy / zoom.value);
  } else pan.value = { x: drag.originX + dx, y: drag.originY + dy };
  drag.changed = true;
}
function up(e:PointerEvent) {
  if(canvas.value?.hasPointerCapture(e.pointerId))canvas.value.releasePointerCapture(e.pointerId);
  drag=undefined;
}
function keydown(e:KeyboardEvent) {
  const input=(e.target as HTMLElement).closest('textarea,input,select');
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s') { e.preventDefault(); if(dirty.value)void save(); return; }
  if(input)return;
  if(!editable.value)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();history(!e.shiftKey);}
  else if(e.key==='F2'||e.key==='Enter'){e.preventDefault();void rename();}
  else if(e.key==='Tab'&&active.value){e.preventDefault();add(true);}
  else if(e.key==='Delete'&&active.value){e.preventDefault();void remove();}
}
function wheel(e: WheelEvent) {
  const rect = canvas.value!.getBoundingClientRect(),
    x = e.clientX - rect.left,
    y = e.clientY - rect.top;
  const next = Math.min(
    2,
    Math.max(0.2, zoom.value * (e.deltaY > 0 ? 0.9 : 1.1)),
  );
  pan.value = {
    x: x - ((x - pan.value.x) * next) / zoom.value,
    y: y - ((y - pan.value.y) * next) / zoom.value,
  };
  zoom.value = next;
}
const edges = computed(() =>
  nodes.value.flatMap((n) => {
    const p = nodes.value.find((p) => p.id === n.parent);
    return p
      ? [
          {
            id: n.id,
            color: n.color,
            d: `M ${p.x + 220} ${p.y + 32} C ${p.x + 245} ${p.y + 32}, ${n.x - 45} ${n.y + 32}, ${n.x} ${n.y + 32}`,
          },
        ]
      : [];
  }),
);
let loadSequence = 0;
async function load(row: BusinessRow) {
  const sequence = ++loadSequence;
  loading.value = true;
  failed.value = false;
  current.value = row;
  undo.value = [];
  redo.value = [];
  selected.value = '';
  editingId.value = '';
  inspectorOpen.value = false;
  try {
    const file = Array.isArray(row.files)
      ? row.files.find((f: { name: string }) => f.name === filename)
      : undefined;
    if (file) {
      const data = await businessApi.file('productroadmaps', row.id, file.id);
      if (sequence !== loadSequence) return;
      const parsed = JSON.parse(
        new TextDecoder().decode(
          Uint8Array.from(atob(data.data || ''), (c) => c.charCodeAt(0)),
        ),
      );
      if (
        parsed.format !== 1 ||
        !Array.isArray(parsed.nodes) ||
        parsed.nodes.length > 300 ||
        parsed.nodes.some(
          (n: Node) =>
            !n ||
            typeof n.id !== 'string' ||
            typeof n.text !== 'string' ||
            n.text.length > 500 ||
            (n.description!==undefined && (typeof n.description!=='string'||n.description.length>5000)) ||
            !Number.isFinite(n.x) ||
            !Number.isFinite(n.y) ||
            !colors.includes(n.color) ||
            typeof n.parent !== 'string',
        ) ||
        new Set(parsed.nodes.map((n: Node) => n.id)).size !==
          parsed.nodes.length
      )
        throw Error('白板文件格式无效');
      nodes.value = parsed.nodes;
    } else {
      nodes.value = [
        {
          id: 'root',
          text: row.name || '产品路线图',
          x: 0,
          y: 160,
          color: colors[0]!,
          parent: '',
        },
        ...String(row.scope || '')
          .split(/[、，,；;\n]+/)
          .filter(Boolean)
          .map((text, i) => ({
            id: `initial-${i}`,
            text,
            x: 320,
            y: i * 96,
            color: colors[(i + 1) % colors.length]!,
            parent: 'root',
          })),
      ];
    }
    snapshot.value = serialized.value;
    await nextTick();
    if (sequence === loadSequence) fit();
  } catch {
    if (sequence !== loadSequence) return;
    failed.value = true;
    nodes.value = [];
    snapshot.value = serialized.value;
    ElMessage.error('白板读取失败，请刷新重试，未覆盖原数据');
  } finally {
    if (sequence === loadSequence) loading.value = false;
  }
}
async function save() {
  if (!editable.value) return false;
  editingId.value = '';
  saving.value = true;
  try {
    const file = new File(
      [JSON.stringify({ format: 1, nodes: nodes.value })],
      filename,
      { type: 'text/plain' },
    );
    const upload = await businessApi.upload(file);
    const row = await businessApi.save('productroadmaps', current.value.id, {
      version: current.value.version,
      files: [
        ...current.value.files
          .filter((f: { name: string }) => f.name !== filename)
          .map((f: { id: string }) => ({ id: f.id })),
        { uploadId: upload.uploadId },
      ],
    });
    current.value = row;
    snapshot.value = serialized.value;
    emit('saved', row);
    ElMessage.success('白板已保存');
    return true;
  } catch {
    return false;
  } finally {
    saving.value = false;
  }
}
async function canLeave() {
  if(saving.value)return false;
  if(!dirty.value)return true;
  try {
    await ElMessageBox.confirm('当前路线图有未保存的修改，请选择保存后继续，或放弃本次修改。关闭此提示可继续编辑。','未保存的路线图',{
      confirmButtonText:'保存后继续',cancelButtonText:'放弃修改',distinguishCancelAndClose:true,closeOnClickModal:false,type:'warning',
    });
    return await save();
  } catch(action) {
    if(action==='cancel'){discard();return true;}
    return false;
  }
}
function discard(){nodes.value=JSON.parse(snapshot.value);undo.value=[];redo.value=[];selected.value='';editingId.value='';emit('dirty',false);}
async function discardChanges(){if(await confirmDiscard(dirty.value,saving.value))discard();}
defineExpose({ canLeave });
onBeforeRouteLeave(canLeave);
function beforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value || saving.value) {
    e.preventDefault();
    e.returnValue = '';
  }
}
let resizeObserver: ResizeObserver | undefined;
function resizeBoard() {
  if (!canvas.value) return;
  canvasHeight.value = expanded.value
    ? window.innerHeight - 118
    : Math.max(
        320,
        window.innerHeight - canvas.value.getBoundingClientRect().top - 92,
      );
  void nextTick(fit);
}
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload);
  window.addEventListener('resize', resizeBoard);
  resizeObserver = new ResizeObserver(resizeBoard);
  if (canvas.value) resizeObserver.observe(canvas.value);
  resizeBoard();
});
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload);
  window.removeEventListener('resize', resizeBoard);
  resizeObserver?.disconnect();
});
watch(expanded, () => nextTick(resizeBoard));
watch(
  () => props.row,
  (row) => {
    if (!loadSequence || row.id !== current.value.id || (row.version !== current.value.version && !dirty.value && !saving.value))
      void load(row);
    else if(row.id===current.value.id && row.version===current.value.version)current.value=row;
  },
  { immediate: true },
);
</script>
<template>
  <div class="whiteboard" :class="{ expanded }" v-loading="loading" @keydown="keydown">
    <div class="tools">
      <div class="board-title">
        <span class="board-symbol">✧</span><strong>思维导图</strong
        ><span class="save-state" :class="{ unsaved: dirty }">{{
          failed
            ? '读取失败'
            : saving
              ? '正在保存…'
              : dirty
                ? '未保存'
                : editable
                  ? '已同步'
                  : '只读'
        }}</span>
      </div>
      <div class="buttons">
        <template v-if="editable || saving">
          <ElButton size="small" :disabled="!editable" @click="add(false)"
            >＋ 主题</ElButton
          ><ElButton
            size="small"
            :disabled="!editable || !active"
            @click="add(true)"
            >＋ 子主题</ElButton
          >
          <ElButton size="small" :disabled="!active || !editable" @click="rename">重命名</ElButton>
          <ElButton size="small" text type="danger" :disabled="!active || !editable" @click="remove">删除主题</ElButton>
          <span class="tool-divider"></span
          ><ElButton
            size="small"
            text
            :disabled="!editable || !undo.length"
            @click="history(true)"
            >撤销</ElButton
          ><ElButton
            size="small"
            text
            :disabled="!editable || !redo.length"
            @click="history(false)"
            >重做</ElButton
          >
          <ElButton
            v-if="dirty"
            size="small"
            text
            :disabled="saving"
            @click="discardChanges"
            >放弃修改</ElButton
          ><ElButton
            size="small"
            type="primary"
            :disabled="!editable || !dirty"
            :loading="saving"
            @click="save"
            >保存</ElButton
          > </template
        ><ElButton
          v-if="nodeDetails!==false"
          size="small"
          text
          :disabled="!active"
          :aria-pressed="inspectorOpen"
          @click="inspectorOpen = !inspectorOpen"
          >节点信息</ElButton
        ><ElButton
          size="small"
          text
          :aria-pressed="expanded"
          @click="expanded = !expanded"
          >{{ expanded ? '退出专注' : '专注模式' }}</ElButton
        >
      </div>
    </div>
    <div class="body" :class="{'has-inspector':active && inspectorOpen && nodeDetails!==false}">
      <div
        ref="canvas"
        class="canvas"
        :style="{ height: canvasHeight + 'px' }"
        role="region"
        tabindex="0"
        aria-label="思维导图画布"
        @pointerdown="down($event)"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @wheel.prevent="wheel"
      >
        <div
          class="world"
          :style="{
            transform: `translate(${pan.x}px,${pan.y}px) scale(${zoom})`,
          }"
        >
          <svg class="edges">
            <path
              v-for="edge in edges"
              :key="edge.id"
              :d="edge.d"
              :stroke="edge.color"
              fill="none"
              stroke-width="2"
            />
          </svg>
          <div
            v-for="node in nodes"
            :key="node.id"
            class="node"
            :class="{ selected: node.id === selected, root: !node.parent }"
            :style="{
              left: `${node.x}px`,
              top: `${node.y}px`,
              '--node-color': node.color,
            }"
            @pointerdown.stop="down($event, node)"
            @dblclick="rename"
          >
            <textarea
              v-if="editingId === node.id && editable"
              v-model="node.text"
              aria-label="主题文字"
              maxlength="500"
              @focus="remember"
              @pointerdown.stop
              @blur="editingId=''"
              @keydown.enter.exact.prevent="editingId=''"
              @keydown.esc.prevent="editingId=''"
            />
            <button
              v-else
              type="button"
              :aria-label="`选择主题：${node.text}`"
              :title="node.text"
              :aria-pressed="selected===node.id"
              @click="selectNode(node)"
            >
              {{
                !node.parent && node.text === current.name
                  ? node.text.split(' · ').at(-1)
                  : node.text || '未命名主题'
              }}
            </button>
          </div>
        </div>
        <div v-if="!nodes.length && !loading" class="empty">
          点击「新主题」开始绘制
        </div>
      </div>
      <aside v-if="active && inspectorOpen && nodeDetails!==false" class="inspector" :style="{maxHeight:canvasHeight+'px'}" aria-label="选中节点信息">
        <h3>节点信息<button type="button" aria-label="关闭节点信息" @click="inspectorOpen=false">×</button></h3>
        <span class="node-kind">{{ stageNode?'阶段主节点':parentNode?'子主题':'独立主题' }}</span>
        <label v-if="editable">节点名称<textarea v-model="active.text" aria-label="节点名称" maxlength="500" @focus="remember" /></label>
        <h4 v-else class="node-heading">{{ active.text || '未命名主题' }}</h4>
        <div v-if="parentNode" class="node-parent"><span>上级节点</span><button type="button" @click="selectNode(parentNode!)">{{ parentNode.text }}</button></div>
        <dl v-if="stageNode" class="node-facts"><template v-for="[label,value] in stageInfo" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></template></dl>
        <label v-if="editable">节点说明<textarea v-model="active.description" aria-label="节点说明" placeholder="补充该节点的功能范围或要求" maxlength="5000" @focus="remember" /></label>
        <section v-else-if="active.description || !stageNode" class="node-description"><h5>节点说明</h5><p>{{ active.description || '暂无节点说明' }}</p></section>
        <section v-if="childNodes.length" class="node-children"><h5>下级节点 <span>{{ childNodes.length }}</span></h5><button v-for="child in childNodes" :key="child.id" type="button" @click="selectNode(child)"><i :style="{background:child.color}" />{{ child.text || '未命名主题' }}<span>›</span></button></section>
        <details v-if="editable" class="node-settings"><summary>层级与样式</summary>
          <label>上级节点<select :value="active.parent" @change="changeParent"><option value="">无（独立主题）</option><option v-for="node in parents" :key="node.id" :value="node.id">{{ node.text }}</option></select></label>
          <p>主题颜色</p><div class="colors"><button v-for="color in colors" :key="color" :aria-label="`主题颜色 ${color}`" :style="{background:color}" @click="remember();active.color=color">{{ active.color===color?'✓':'' }}</button></div>
        </details>
      </aside>
    </div>
    <footer>
      <span class="canvas-help"
        >{{ editable ? '单击选择 · 双击编辑 · 拖动调整 · Tab 添加子主题' : '浏览模式'
        }}<span class="help-separator">/</span>拖动空白平移 · 滚轮缩放<span
          class="help-separator"
          >/</span
        >{{ nodes.length }} 个主题</span
      >
      <div>
        <ElButton size="small" text @click="zoom = Math.max(0.2, zoom - 0.1)"
          >−</ElButton
        ><span>{{ Math.round(zoom * 100) }}%</span
        ><ElButton @click="zoom = Math.min(2, zoom + 0.1)">＋</ElButton
        ><ElButton size="small" text @click="fit">适应画布</ElButton>
      </div>
    </footer>
  </div>
</template>
<style scoped>
.expanded {
  display: flex;
  flex-direction: column;
}
.expanded .body {
  flex: 1;
  min-height: 0;
}
.expanded .canvas {
  height: 100% !important;
}
.expanded footer,
.expanded .tools {
  flex-shrink: 0;
}
.whiteboard {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 14px;
  overflow: hidden;
  background: var(--el-bg-color);
  box-shadow: 0 3px 18px #17255405;
}
.whiteboard.expanded {
  position: fixed;
  inset: 12px;
  z-index: 1900;
  box-shadow: 0 0 0 100vmax #0f172a55;
}
.tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  min-height: 56px;
  flex-wrap: wrap;
}
.board-title {
  display: flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
}
.board-title strong {
  font-size: 13px;
  font-weight: 600;
}
.board-symbol {
  color: var(--el-color-primary);
  font-size: 22px;
}
.save-state {
  font-size: 11px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-light);
  padding: 3px 8px;
  border-radius: 20px;
}
.save-state.unsaved {
  color: var(--el-color-warning);
  background: var(--el-color-warning-light-9);
}
.buttons {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.buttons .el-button {
  margin: 0;
}
.tool-divider {
  height: 16px;
  width: 1px;
  background: var(--el-border-color-lighter);
  margin: 0 5px;
}
.body {
  position: relative;
  display:grid;
  grid-template-columns:minmax(0,1fr);
}
.body.has-inspector { grid-template-columns:minmax(0,1fr) 300px; }
.canvas {
  position: relative;
  min-width: 0;
  overflow: hidden;
  background-color: var(--el-fill-color-blank);
  background-image: radial-gradient(
    var(--el-border-color) 0.7px,
    transparent 0.7px
  );
  background-size: 24px 24px;
  touch-action: none;
  cursor: grab;
}
.canvas:active {
  cursor: grabbing;
}
.canvas:focus { outline: none; }
.canvas:focus-visible { box-shadow: inset 0 0 0 2px var(--el-color-primary-light-5); }
.world {
  position: absolute;
  transform-origin: 0 0;
}
.edges {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: visible;
  pointer-events: none;
  opacity: 0.55;
}
.node {
  position: absolute;
  width: 220px;
  height: 64px;
  border: 1px solid
    color-mix(in srgb, var(--node-color) 32%, var(--el-bg-color));
  border-radius: 12px;
  background: var(--el-bg-color);
  box-shadow: 0 3px 10px #0f172a08;
  cursor: move;
  padding: 10px 18px;
  transition: box-shadow 0.15s;
}
.node::before {
  content: '';
  position: absolute;
  left: -4px;
  top: 28px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--node-color);
}
.node.root {
  background: var(--node-color);
  color: white;
  border-color: var(--node-color);
  box-shadow: 0 6px 18px #2563eb20;
}
.node.root::before {
  display: none;
}
.node.selected {
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--node-color) 12%, transparent);
}
.node:hover {
  box-shadow: 0 5px 16px #0f172a12;
}
.node button,
.node textarea {
  display: block;
  width: 100%;
  height: 100%;
  font-size: 16px;
  line-height: 1.6;
  text-align: left;
  overflow: auto;
  overflow-wrap: anywhere;
  resize: none;
  background: transparent;
  color: inherit;
  outline: none;
}
.node.root button,
.node.root textarea {
  font-weight: 600;
}
.inspector {
  min-width:0;
  overflow: auto;
  padding: 16px;
  border-left: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
}
.node-kind{font-size:11px;color:var(--el-text-color-secondary);display:block;margin-bottom:8px}
.node-heading{font-size:15px;font-weight:600;line-height:1.6;margin-bottom:16px;overflow-wrap:anywhere}
.node-facts{margin:12px 0}.node-facts dt,.node-description h5,.node-children h5,.node-parent>span{font-size:12px;color:var(--el-text-color-secondary);margin:12px 0 4px}.node-facts dd,.node-description p{margin:0;font-size:13px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--el-text-color-primary)}
.node-parent button{display:block;text-align:left;font-size:13px;color:var(--el-color-primary);overflow-wrap:anywhere}
.node-facts{display:grid;grid-template-columns:76px minmax(0,1fr);gap:8px}.node-facts dt{margin:0;line-height:1.7}
.node-children>button{display:flex;gap:8px;align-items:center;width:100%;text-align:left;padding:8px 0;font-size:13px;overflow-wrap:anywhere}.node-children>button:hover{color:var(--el-color-primary)}.node-children i{width:6px;height:6px;border-radius:50%;flex-shrink:0}.node-children button>span{margin-left:auto}.node-settings{border-top:1px solid var(--el-border-color-lighter);margin-top:16px;padding-top:12px}.node-settings summary{cursor:pointer;font-size:12px;margin-bottom:12px}
@media(max-width:700px){.body.has-inspector{grid-template-columns:minmax(0,1fr)}.inspector{border-left:0;border-top:1px solid var(--el-border-color-lighter);max-height:320px!important}}
.inspector h3 {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 18px;
}
.inspector h3 button {
  font-size: 20px;
  color: var(--el-text-color-secondary);
}
.inspector label {
  display: block;
  font-size: 12px;
  margin-bottom: 16px;
  color: var(--el-text-color-secondary);
}
.inspector textarea,
.inspector select {
  display: block;
  width: 100%;
  margin-top: 8px;
  border: 1px solid var(--el-border-color);
  border-radius: 6px;
  padding: 8px;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
}
.inspector textarea {
  height: 80px;
  resize: vertical;
}
.inspector p {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.colors {
  display: flex;
  gap: 10px;
  margin: 12px 0 20px;
}
.colors button {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: white;
}
footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 8px 16px;
  border-top: 1px solid var(--el-border-color-lighter);
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
footer > div {
  display: flex;
  align-items: center;
  gap: 8px;
}
.help-separator {
  padding: 0 12px;
  opacity: 0.4;
}
.empty {
  padding: 80px;
  text-align: center;
  color: var(--el-text-color-secondary);
}
@media (max-width: 900px) {
  .canvas-help {
    display: none;
  }
  footer {
    justify-content: flex-end;
  }
  .buttons {
    gap: 2px;
  }
  .tools {
    padding: 10px;
  }
  .board-navigation select {
    max-width: 200px;
  }
}
</style>
