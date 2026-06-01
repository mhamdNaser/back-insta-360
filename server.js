require("dotenv").config();

const express = require("express");
const cors = require("cors");
const axios = require("axios");
const { XMLParser } = require("fast-xml-parser");

const app = express();
app.use(cors());

const {
  PORT,
  NEXTCLOUD_BASE_URL,
  NEXTCLOUD_USERNAME,
  NEXTCLOUD_PASSWORD,
  NEXTCLOUD_FOLDER,
} = process.env;

const auth = {
  username: NEXTCLOUD_USERNAME,
  password: NEXTCLOUD_PASSWORD,
};

function davFolderUrl() {
  return `${NEXTCLOUD_BASE_URL}/remote.php/dav/files/${encodeURIComponent(
    NEXTCLOUD_USERNAME
  )}/${NEXTCLOUD_FOLDER}/`;
}

app.get("/api/images", async (req, res) => {
  try {
    const response = await axios({
      method: "PROPFIND",
      url: davFolderUrl(),
      auth,
      headers: {
        Depth: "1",
      },
    });

    const parser = new XMLParser({
      ignoreAttributes: false,
    });

    const data = parser.parse(response.data);
    const responses = data["d:multistatus"]["d:response"];

    const files = responses
      .map((item) => {
        const href = item["d:href"];
        const decoded = decodeURIComponent(href);
        const name = decoded.split("/").filter(Boolean).pop();

        return name;
      })
      .filter((name) => /\.(jpg|jpeg|png)$/i.test(name));

    res.json(files);
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch images from Nextcloud",
      error: error.message,
    });
  }
});

app.get("/api/images/:filename", async (req, res) => {
  try {
    const filename = req.params.filename;

    const fileUrl = `${davFolderUrl()}${encodeURIComponent(filename)}`;

    const response = await axios.get(fileUrl, {
      auth,
      responseType: "arraybuffer",
    });

    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.send(Buffer.from(response.data));
  } catch (error) {
    console.error("Image load error:", error.response?.status, error.message);

    res.status(404).json({
      message: "Image not found",
      status: error.response?.status,
      error: error.message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});