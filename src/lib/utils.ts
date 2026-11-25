export { cn } from "cn";

/**
 * Automatically adjusts datetime-local input value to 7:00 PM (19:00)
 * when "Today" is selected or clicked in the browser calendar.
 */
export function adjustDueDateTime(newVal: string, prevVal: string = ''): string {
  if (!newVal || typeof newVal !== 'string') return newVal;
  if (!newVal.includes('T')) return newVal;

  const [newDate, newTime] = newVal.split('T');
  if (!newDate) return newVal;

  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  if (newDate === todayStr) {
    const [prevDate] = (prevVal || '').split('T');

    let isTodayAutoClicked = false;
    if (!prevVal || prevDate !== todayStr) {
      isTodayAutoClicked = true;
    } else if (newTime) {
      const [h, m] = newTime.split(':').map(Number);
      const curH = now.getHours();
      const curM = now.getMinutes();
      const diffM = Math.abs((h * 60 + m) - (curH * 60 + curM));
      // When Chrome's "Today" button is clicked, it populates current clock time
      if (diffM <= 5) {
        isTodayAutoClicked = true;
      }
    }

    if (isTodayAutoClicked) {
      return `${todayStr}T19:00`;
    }
  }

  return newVal;
}
