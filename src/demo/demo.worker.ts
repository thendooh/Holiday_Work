import { DEMO_SONG } from './demoSong';
import { produceDemo } from './demoTrack';

const track = produceDemo(DEMO_SONG);
postMessage(track, { transfer: [track.left.buffer, track.right.buffer] });
