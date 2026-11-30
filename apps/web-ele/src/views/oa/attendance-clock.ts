import { ElMessageBox } from 'element-plus';
import { bt } from '#/locales/business';

function workDuration(todayWorkedMs: number) {
  const minutes = Math.max(
    0,
    Math.floor(todayWorkedMs / 60000),
  );
  const hours = Math.trunc(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes
    ? bt('{hours} 小时 {minutes} 分钟', {hours, minutes: restMinutes})
    : bt('{hours} 小时', {hours});
}

export async function showOffWorkDialog(
  todayWorkedMs: number,
) {
  try {
    await ElMessageBox.alert(
      bt('下班愉快，今天又努力工作了 {duration}哦。', {duration: workDuration(todayWorkedMs)}),
      bt('签退成功'),
      {
        confirmButtonText: bt('好的'),
        type: 'success',
      },
    );
  } catch {
    // Closing the dialog is enough; no extra handling is required.
  }
}
