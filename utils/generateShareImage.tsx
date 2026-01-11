import { ReportData } from "@/app/actions";

export async function generateShareImage(
  canvasElement: HTMLCanvasElement,
  reportData: ReportData
): Promise<Blob | null> {
  const width = 1200;
  const height = 630;
  const ctx = document.createElement("canvas");
  ctx.width = width;
  ctx.height = height;
  const context = ctx.getContext("2d");
  if (!context) return null;

  // 1. Draw Background
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);

  // 2. Capture Current Canvas State
  const ballDataUrl = canvasElement.toDataURL("image/png");
  const ballImg = new Image();
  ballImg.src = ballDataUrl;
  await new Promise((resolve) => {
    ballImg.onload = resolve;
  });

  // 3. Composition: Move the centered ball to the left
  // We take the square center of the source image (the ball)
  // And draw it large on the left side of our output canvas
  const sSize = Math.min(ballImg.width, ballImg.height);
  const sx = (ballImg.width - sSize) / 2;
  const sy = (ballImg.height - sSize) / 2;

  const destSize = 850; // Large ball
  const destX = width * 0.25 - destSize / 2; // Centered on the left quarter
  const destY = height / 2 - destSize / 2;   // Centered vertically

  context.save();
  // Optional: Add a slight rotation to the 2D image for dynamism, 
  // since we aren't rotating the 3D model anymore.
//   context.rotate(-5 * Math.PI / 180); 
  context.scale(1.2, 1.2);
  
  context.drawImage(
    ballImg,
    sx, sy, sSize, sSize, // Source Crop
    destX, destY, destSize, destSize // Destination
  );
  context.restore();

  // 4. Draw Text (Right Side)
  const text = reportData.query;
  context.fillStyle = "#000000";
  context.textAlign = "right";
  context.textBaseline = "bottom";

  const fontSize = 80;
  const lineHeight = fontSize * 1.1;
  context.font = `700 ${fontSize}px "GoogleSans", sans-serif`;

  // Text Wrapping
  // Constrain text to the right 35% of the card
  const maxWidth = width * 0.4;
  const x = width - 60;
  let y = height - 60;

  const words = text.split(" ");
  let line = "";
  const lines: string[] = [];

  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + " ";
    const metrics = context.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      lines.push(line);
      line = words[n] + " ";
    } else {
      line = testLine;
    }
  }
  lines.push(line);

  lines.reverse().forEach((l) => {
    context.fillText(l.trim(), x, y);
    y -= lineHeight;
  });

  return new Promise((resolve) => {
    ctx.toBlob((blob) => {
      resolve(blob);
    }, "image/png");
  });
}