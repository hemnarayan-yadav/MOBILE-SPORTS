// The two half lengths of a match, each picked from a list of whole minutes —
// on a new match and on an upcoming match's pre-match screen. A list rather
// than a typed number: nothing out of range can be entered, so there is no
// error to show. The sheet lists values as strings, so they are numbers again
// on the way out — and its blank first row is no length at all, so picking it
// leaves the half as it was.
import { useTranslation } from 'react-i18next';
import SelectSheetField from '../../common/SelectSheetField.jsx';
import { HALF_MINUTE_CHOICES } from './halfLengths.js';

const OPTIONS = HALF_MINUTE_CHOICES.map((minutes) => ({
  value: String(minutes),
  label: String(minutes),
}));

/**
 * @param {{ first: number, second: number }} props.value
 * @param {(value: { first: number, second: number }) => void} props.onChange
 */
export default function HalfLengthFields({ value, onChange, disabled = false }) {
  const { t } = useTranslation();
  const pick = (half) => (minutes) => {
    if (minutes) onChange({ ...value, [half]: Number(minutes) });
  };
  return (
    <>
      <SelectSheetField
        label={t('match.firstHalfMinutes')}
        value={String(value.first)}
        options={OPTIONS}
        disabled={disabled}
        onChange={pick('first')}
      />
      <SelectSheetField
        label={t('match.secondHalfMinutes')}
        value={String(value.second)}
        options={OPTIONS}
        disabled={disabled}
        onChange={pick('second')}
      />
    </>
  );
}
