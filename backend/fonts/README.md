Place licensed document fonts here before building the backend image.

Recommended for Word-like DOCX to PDF conversion:
- times.ttf
- timesbd.ttf
- timesi.ttf
- timesbi.ttf
- arial.ttf
- arialbd.ttf
- ariali.ttf
- arialbi.ttf

The Dockerfile copies .ttf, .ttc, and .otf files from this directory into the image and runs fc-cache.
