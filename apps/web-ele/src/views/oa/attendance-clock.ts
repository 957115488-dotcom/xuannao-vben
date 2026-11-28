import { ElMessageBox } from 'element-plus';

function workDuration(todayWorkedMs: number) {
  const minutes = Math.max(
    0,
    Math.floor(todayWorkedMs / 60000),
  );
  const hours = Math.trunc(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes
    ? `${hours} 小时 ${restMinutes} 分钟`
    : `${hours} 小时`;
}

export async function showOffWorkDialog(
  todayWorkedMs: number,
) {
  try {
    await ElMessageBox.alert(
      `下班愉快，今天又努力工作了 ${workDuration(todayWorkedMs)}哦。`,
      '签退成功',
      {
        confirmButtonText: '好的',
        type: 'success',
      },
    );
  } catch {
    // Closing the dialog is enough; no extra handling is required.
  }
}
