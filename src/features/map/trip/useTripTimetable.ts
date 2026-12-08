import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { useSettings } from '../../../context/SettingsContext';
import { getRouteFares, getRouteSchedules } from '../../../services/supabaseTransport';
import { formatDepartureTime } from '../../routes/utils/schedules';
import { nextDeparture, pickFare, pickSchedule } from './timetable';

interface TripTimetableInput {
  routeId: string | null;
  routeName: string | null;
  boardSeq?: number | null;
  alightSeq?: number | null;
}

/** Textos ya traducidos de próxima salida y pasaje; null en lo que la ruta no tenga publicado. */
export function useTripTimetable({ routeId, routeName, boardSeq, alightSeq }: TripTimetableInput) {
  const { t, language } = useSettings();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const { data: schedules } = useQuery({
    queryKey: ['route-schedules', routeId],
    queryFn: () => getRouteSchedules(routeId!),
    enabled: Boolean(routeId),
    staleTime: 5 * 60_000,
  });
  const { data: fares } = useQuery({
    queryKey: ['route-fares', routeId],
    queryFn: () => getRouteFares(routeId!),
    enabled: Boolean(routeId),
    staleTime: 5 * 60_000,
  });

  const schedule = schedules && routeName ? pickSchedule(schedules, routeName) : null;
  const next = schedule ? nextDeparture(schedule, now) : null;
  const nextFrom = next?.from;
  const nextTime = next?.time;
  const nextToday = next?.today;

  const departure = useMemo(() => {
    if (!nextFrom || !nextTime) return null;
    const time = formatDepartureTime(nextTime, language);
    return nextToday
      ? {
          title: t('map.departureTitle').replace('{from}', nextFrom).replace('{time}', time),
          detail: t('map.departureDetail'),
        }
      : {
          title: t('map.departureDoneTitle').replace('{from}', nextFrom),
          detail: t('map.departureDoneDetail').replace('{time}', time),
        };
  }, [nextFrom, nextTime, nextToday, language, t]);

  const fare = fares ? pickFare(fares, boardSeq, alightSeq) : null;
  const fareText = fare
    ? t(fare.upTo ? 'map.fareUpTo' : 'map.fare').replace('{price}', `$${fare.price.toFixed(2)}`)
    : null;

  return { departure, fareText };
}
