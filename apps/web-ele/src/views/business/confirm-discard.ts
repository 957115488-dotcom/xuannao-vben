import { bt } from '#/locales/business';
import { ElMessageBox } from 'element-plus';

export async function confirmDiscard(dirty: boolean, saving = false) {
  if (saving) return false;
  if (!dirty) return true;
  try {
    await ElMessageBox.confirm(bt('有尚未保存的修改，确定放弃吗？'), bt('未保存的修改'), {
      confirmButtonText: bt('放弃修改'), cancelButtonText: bt('继续编辑'), type: 'warning',
    });
    return true;
  } catch { return false; }
}
