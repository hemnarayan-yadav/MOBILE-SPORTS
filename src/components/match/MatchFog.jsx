// Both teams' colours as the fog behind a match: team A from the left, team B
// from the right (the web's utils/matchFog.js and its `.fog-deep` / `.fog-soft`).
// It fills the box it is put in and draws nothing when neither team has a
// colour. Still, so it costs nothing as a match moves.
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { accentPalette, isAccent } from '../../utils/accentPalette.js';

// Deep for a dark scoreboard (the shade that carries white text), soft for a card.
const DEEP = Object.freeze({ shade: 'strong', opacity: 0.75 });
const SOFT = Object.freeze({ shade: 'base', opacity: 0.16 });

const SIDES = Object.freeze([
  { id: 'fogA', cx: '0%', cy: '40%' },
  { id: 'fogB', cx: '100%', cy: '60%' },
]);

export default function MatchFog({ teamA, teamB, deep = false }) {
  const { shade, opacity } = deep ? DEEP : SOFT;
  const fogs = [teamA, teamB]
    .map((team, index) => ({ ...SIDES[index], accent: team?.accentColor }))
    .filter(({ accent }) => isAccent(accent));
  if (fogs.length === 0) return null;
  return (
    // The box is the card's, its padding included; an Svg given 100% itself
    // would measure the inside of the padding and stop short of the edges.
    <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="match-fog">
      <Svg width="100%" height="100%">
        <Defs>
          {fogs.map(({ id, cx, cy, accent }) => {
            const color = `rgb(${accentPalette(accent)[shade].join(', ')})`;
            return (
              <RadialGradient key={id} id={id} cx={cx} cy={cy} rx="65%" ry="115%">
                <Stop offset="0" stopColor={color} stopOpacity={opacity} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </RadialGradient>
            );
          })}
        </Defs>
        {fogs.map(({ id }) => (
          <Rect key={id} width="100%" height="100%" fill={`url(#${id})`} />
        ))}
      </Svg>
    </View>
  );
}
