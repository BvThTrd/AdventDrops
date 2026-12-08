import { useTranslation } from 'react-i18next'
import { NumberTicker } from '../../shared/magic/NumberTicker'
import { countdown } from './tiles'

export function Countdown({ unlockAt, now }: { unlockAt: string; now: number }) {
  const { t } = useTranslation()
  const { days, hours, minutes } = countdown(unlockAt, now)
  if (days > 0) return <>{t('friend.inDays', { days, hours })}</>
  if (hours > 0) return <>{t('friend.inHours', { hours, minutes })}</>
  return <>{t('friend.inMinutes', { minutes: Math.max(1, minutes) })}</>
}

export function TickingCountdown({ unlockAt, now }: { unlockAt: string; now: number }) {
  const { t } = useTranslation()
  const { days, hours, minutes } = countdown(unlockAt, now)
  return (
    <span className="tabular-nums">
      {days > 0 && (
        <>
          <NumberTicker value={days} />
          {t('friend.units.d')}{' '}
        </>
      )}
      {(days > 0 || hours > 0) && (
        <>
          <NumberTicker value={hours} />
          {t('friend.units.h')}{' '}
        </>
      )}
      <NumberTicker value={days > 0 || hours > 0 ? minutes : Math.max(1, minutes)} pad={days > 0 || hours > 0 ? 2 : 1} />
      {t('friend.units.m')}
    </span>
  )
}
