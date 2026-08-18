export const getNextTimes = (currentTime: string): string => {
  const [time, period] = currentTime.split(' ');
  const [hours, minutes] = time.split(':').map(Number);

  const nextTimes = [];
  for (let i = 1; i <= 2; i++) {
    const nextHour = hours + i;
    const nextPeriod = nextHour >= 12 ? 'PM' : 'AM';
    const displayHour = nextHour > 12 ? nextHour - 12 : nextHour;
    nextTimes.push(`${displayHour}:${minutes.toString().padStart(2, '0')} ${nextPeriod}`);
  }

  return nextTimes.join(', ');
};

/**
 * Devuelve un token corto de tiempo transcurrido para interpolar en traducciones
 * (p. ej. "40 s", "5 min", "2 h"). No inventa datos: recibe un timestamp real.
 */
export const formatElapsedShort = (fromMs: number, now: Date): string => {
  const diffSeconds = Math.max(0, Math.floor((now.getTime() - fromMs) / 1000));
  if (diffSeconds < 60) return `${diffSeconds} s`;
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} min`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} d`;
};

export const getTimeStatus = (stopTime: string, now: Date) => {
  const [time, period] = stopTime.split(' ');
  const [hours, minutes] = time.split(':').map(Number);
  const adjustedHours = period === 'PM' && hours !== 12 ? hours + 12 : hours;

  const stopDate = new Date();
  stopDate.setHours(adjustedHours, minutes, 0, 0);

  const diffMs = stopDate.getTime() - now.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));

  if (diffMins < 0) return { status: 'passed', text: 'Pasó' };
  if (diffMins <= 5) return { status: 'arriving', text: `${diffMins} min` };
  if (diffMins <= 15) return { status: 'soon', text: `${diffMins} min` };
  return { status: 'scheduled', text: stopTime };
};
