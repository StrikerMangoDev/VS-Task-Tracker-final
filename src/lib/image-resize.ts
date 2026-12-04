/**
 * Resizes and center-crops an image file to at most 500x500 JPEG on the client.
 * Falls back to the original file if resizing is unsupported or fails.
 */
export async function cropImageToSquareJpeg(originalFile: File): Promise<File> {
  if (!originalFile.type.startsWith('image/')) {
    return originalFile;
  }

  try {
    return await new Promise<File>((resolve) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          try {
            const minDim = Math.min(img.width, img.height);
            const startX = (img.width - minDim) / 2;
            const startY = (img.height - minDim) / 2;
            const targetDim = Math.min(minDim, 500);

            const canvas = document.createElement('canvas');
            canvas.width = targetDim;
            canvas.height = targetDim;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(originalFile);
              return;
            }

            ctx.drawImage(img, startX, startY, minDim, minDim, 0, 0, targetDim, targetDim);
            canvas.toBlob(
              (blob) => {
                if (blob) {
                  resolve(
                    new File([blob], originalFile.name.replace(/\.[^.]+$/, '.jpg'), {
                      type: 'image/jpeg',
                    })
                  );
                } else {
                  resolve(originalFile);
                }
              },
              'image/jpeg',
              0.88
            );
          } catch {
            resolve(originalFile);
          }
        };
        img.onerror = () => resolve(originalFile);
        img.src = event.target?.result as string;
      };
      reader.onerror = () => resolve(originalFile);
      reader.readAsDataURL(originalFile);
    });
  } catch {
    return originalFile;
  }
}
