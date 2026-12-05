// Audio Lab: <Video> audio spike verification app (temporary, project-owned).
// Mounts a 1x1 <Video> playing a 6 s mp3 (no video stream), polls getStatus(),
// plays one interface Sound at t=2 s while the music plays, logs everything,
// then exits. Run under the desktop preview; the log lines are the evidence.
import {useEffect, useRef, useState} from 'react';
import {AppRegistry, View, Text, Video, Sound, BackHandler} from '@ps5-react/core';
import confirm from './assets/sounds/confirm.wav';

function App() {
  const video = useRef(null);
  const [lines, setLines] = useState(['starting']);
  const log = msg => {
    console.log(`AUDIOLAB ${msg}`);
    setLines(prev => [...prev.slice(-7), msg]);
  };

  useEffect(() => {
    const t0 = Date.now();
    const stamp = () => ((Date.now() - t0) / 1000).toFixed(1);
    const timer = setInterval(() => {
      const s = video.current?.getStatus();
      if (s) log(`t=${stamp()} state=${s.state} pos=${s.position.toFixed(2)}/${s.duration.toFixed(2)} ` +
        `audio=${s.audioCodec || '-'} clock=${s.audioClock ? 'audio' : 'wall'} ${s.width}x${s.height} ` +
        `err=${s.error || '-'}`);
    }, 500);
    const soundTimer = setTimeout(() => {
      const ok = Sound.play(confirm, {volume: 1});
      const s = video.current?.getStatus();
      log(`sound played=${ok} music-pos=${s ? s.position.toFixed(2) : '?'} state=${s ? s.state : '?'}`);
    }, 2000);
    const endTimer = setTimeout(() => {
      const s = video.current?.getStatus();
      log(`done state=${s ? s.state : '?'} pos=${s ? s.position.toFixed(2) : '?'} exiting`);
      BackHandler.exitApp();
    }, 9000);
    return () => { clearInterval(timer); clearTimeout(soundTimer); clearTimeout(endTimer); };
  }, []);

  return (
    <View className="w-screen h-screen bg-ink px-24 py-16 gap-4">
      <Video ref={video} source="/app0/media/test-440hz-6s.mp3"
        style={{position: 'absolute', left: 0, top: 0, width: 1, height: 1}}
        onLoad={({duration}) => log(`onLoad duration=${duration}`)}
        onEnd={() => log('onEnd fired')}
        onError={({error}) => log(`onError ${error}`)} />
      <Text className="font-inter text-title text-white">Audio Lab: 1x1 Video + Sound coexistence</Text>
      <Text className="font-inter text-hint text-accent">mp3 440 Hz 6 s at 1x1; Sound.play at t=2 s; exits at t=9 s</Text>
      {lines.map((line, index) => (
        <Text key={index} className="font-inter text-body text-white">{line}</Text>
      ))}
    </View>
  );
}

AppRegistry.registerComponent('audio-lab', () => App);
