const frame = '/modular/gallery/frame.webp';
const insulation = '/modular/gallery/insulation.webp';
const services = '/modular/gallery/services.webp';
const formDetail = '/modular/gallery/form-detail.webp';
const castingBay = '/modular/gallery/casting-bay.webp';
const castShell = '/modular/gallery/cast-shell.webp';
const concretePour = '/modular/gallery/concrete-pour.webp';
const installedHome = '/modular/gallery/installed-home.webp';

interface GalleryItem {
  src: string;
  stage: string;
  caption: string;
  alt: string;
}

export const galleryHeading = 'Making a modular shell';

export const gallery: GalleryItem[] = [
  {
    src: frame, stage: 'Structural frame',
    caption: 'The floor joists span the steel frame.',
    alt: 'View through the open steel frame, with the crane slings above the exposed floor joists.',
  },
  {
    src: insulation, stage: 'Insulated panels',
    caption: 'Mesh-covered EPS panels define the door and window openings.',
    alt: 'White insulation panels between steel corner posts, with openings on the long wall and the end wall.',
  },
  {
    src: services, stage: 'Electrical conduits',
    caption: 'Conduits run across the ceiling to the junction boxes.',
    alt: 'Inside the shell, blue electrical boxes and conduits sit against the ceiling mesh.',
  },
  {
    src: formDetail, stage: 'Formwork detail',
    caption: 'Formwork closes around the insulated walls.',
    alt: 'Close view of green formwork beside exposed white insulation and steel mesh.',
  },
  {
    src: castingBay, stage: 'Casting bay',
    caption: 'The outer forms surround the shell, leaving the doorway open.',
    alt: 'Green ribbed forms enclose the module, with a diagonal brace and a clear door opening.',
  },
  {
    src: concretePour, stage: 'Pour setup',
    caption: 'The casting machine stands beside the shell, ready for the micro concrete pour.',
    alt: 'A stationary yellow casting machine in front of green wall forms braced around the shell.',
  },
  {
    src: castShell, stage: 'De-shuttering',
    caption: 'Removing the forms reveals the micro concrete surface.',
    alt: 'Reconstructed view of the bare concrete shell on temporary supports before doors and windows are fitted.',
  },
  {
    src: installedHome, stage: 'Installed home',
    caption: 'Timber steps lead up to the entrance deck.',
    alt: 'Finished modular home with glazed windows, a single entrance and a raised deck with steps and dark handrails.',
  },
];
