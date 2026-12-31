// sceneManager3d.js: what SceneManager3D (src/render3d/SceneManager3D.ts) holds that is no thing: its timers, paths, sounds and the shapes of its walls, each by its name in sceneManager3d.yml or in the game. lengths in metres, as the place
export const nodes = {
  sunLight: {
    type: "DirectionalLight",
    light: { type: "directional", color: [1, 1, 1, 1], energy: 1.72 },
  },
  sun: {
    type: "DirectionalLight",
    light: { type: "directional", color: [1, 0.96471, 0.86667, 1], energy: 1.75 },
  },
  rimLight: {
    type: "DirectionalLight",
    light: { type: "directional", color: [0.21961, 0.74118, 0.97255, 1], energy: 0.7 },
  },
  studioFillLight: {
    type: "PointLight",
    light: { type: "point", color: [0.98431, 0.74902, 0.14118, 1], energy: 0.5, range: 12 },
  },
};
