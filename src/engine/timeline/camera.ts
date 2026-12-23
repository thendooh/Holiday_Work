/** How a clip is being looked at. At rest it simply fills the frame. */
export interface Camera {
  /** Where the camera points, in frame widths and heights from the clip's centre. */
  x: number;
  y: number;
  /** 2 means twice as close. */
  zoom: number;
  /** Radians, clockwise. */
  angle: number;
}

export const AT_REST: Camera = { x: 0, y: 0, zoom: 1, angle: 0 };

/** Adds several movements together. */
export function combine(...cameras: Camera[]): Camera {
  return cameras.reduce((a, b) => ({
    x: a.x + b.x,
    y: a.y + b.y,
    zoom: a.zoom * b.zoom,
    angle: a.angle + b.angle,
  }));
}
