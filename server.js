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
  NEXTCLOUD_ROOT_FOLDER,
} = process.env;

const auth = {
  username: NEXTCLOUD_USERNAME,
  password: NEXTCLOUD_PASSWORD,
};

function encodePath(path) {
  return path
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
}

function davUrl(folderPath = "") {
  const encodedUser = encodeURIComponent(NEXTCLOUD_USERNAME);
  const encodedPath = encodePath(folderPath);

  return `${NEXTCLOUD_BASE_URL}/remote.php/dav/files/${encodedUser}/${encodedPath}/`;
}

async function propfind(folderPath) {
  const response = await axios({
    method: "PROPFIND",
    url: davUrl(folderPath),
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

  return Array.isArray(responses) ? responses : [responses];
}

function extractNameFromHref(href) {
  const decoded = decodeURIComponent(href);
  return decoded.split("/").filter(Boolean).pop();
}

function isDirectory(item) {
  const propstat = item["d:propstat"];
  const prop = Array.isArray(propstat)
    ? propstat[0]["d:prop"]
    : propstat["d:prop"];

  return prop["d:resourcetype"] && prop["d:resourcetype"]["d:collection"] !== undefined;
}

function isImageFile(name) {
  return /\.(jpg|jpeg|png)$/i.test(name);
}

app.get("/api/folders", async (req, res) => {
  try {
    const rootFolder = NEXTCLOUD_ROOT_FOLDER;
    const items = await propfind(rootFolder);

    const folders = items
      .filter((item) => {
        const name = extractNameFromHref(item["d:href"]);
        return name !== rootFolder.split("/").filter(Boolean).pop();
      })
      .filter(isDirectory)
      .map((item) => {
        const name = extractNameFromHref(item["d:href"]);
        return {
          name,
          path: `${rootFolder}/${name}`,
        };
      });

    res.json(folders);
  } catch (error) {
    console.error("Folders error:", error.response?.status, error.message);
    res.status(500).json({
      message: "Failed to fetch folders",
      error: error.message,
    });
  }
});

app.get("/api/images", async (req, res) => {
  try {
    const folderPath = req.query.folder;

    if (!folderPath) {
      return res.status(400).json({
        message: "folder query parameter is required",
      });
    }

    const items = await propfind(folderPath);

    const images = items
      .filter((item) => !isDirectory(item))
      .map((item) => extractNameFromHref(item["d:href"]))
      .filter(isImageFile);

    res.json(images);
  } catch (error) {
    console.error("Images error:", error.response?.status, error.message);
    res.status(500).json({
      message: "Failed to fetch images",
      error: error.message,
    });
  }
});

app.get("/api/image", async (req, res) => {
  try {
    const { folder, filename } = req.query;

    if (!folder || !filename) {
      return res.status(400).json({
        message: "folder and filename are required",
      });
    }

    const fileUrl = `${davUrl(folder)}${encodeURIComponent(filename)}`;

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
      error: error.message,
    });
  }
});

app.listen(PORT, () => {
  console.log(`Backend running on port ${PORT}`);
});