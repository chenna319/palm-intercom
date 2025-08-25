// server/index.js
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const http = require("http");
const socketIo = require("socket.io");
const xlsx = require("xlsx");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

// Middleware
app.use(cors());
app.use(express.json());

// MongoDB Connection
mongoose.connect(
  process.env.MONGODB_URI || "mongodb://localhost:27017/palm-fruit-collection",
  {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  }
);

// Farmer Entry Schema
const farmerEntrySchema = new mongoose.Schema({
  farmerCode: { type: String, required: true, unique: true },
  weight: { type: Number, default: 0 },
  unripe: { type: Number, default: 0 },
  underRipe: { type: Number, default: 0 },
  waste: { type: Number, default: 0 },
  longStalk: { type: Number, default: 0 },
  cluster: { type: String, default: "" },
  status: {
    type: String,
    enum: ["Pending", "Grading", "Weight Added", "Complete"],
    default: "Pending",
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const FarmerEntry = mongoose.model("FarmerEntry", farmerEntrySchema);

// Socket.IO for real-time updates
io.on("connection", (socket) => {
  console.log("Client connected");

  socket.on("disconnect", () => {
    console.log("Client disconnected");
  });
});

// Routes
app.get("/api/entries", async (req, res) => {
  try {
    const entries = await FarmerEntry.find().sort({ createdAt: -1 });
    res.json(entries);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.post("/api/entries", async (req, res) => {
  try {
    const { farmerCode } = req.body;

    const existingEntry = await FarmerEntry.findOne({ farmerCode });
    if (existingEntry) {
      return res.status(400).json({ message: "Farmer code already exists" });
    }

    const entry = new FarmerEntry({ farmerCode });
    await entry.save();

    io.emit("entryUpdated", entry);
    res.status(201).json(entry);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.put("/api/entries/:id/grade", async (req, res) => {
  try {
    const { unripe, underRipe, waste, longStalk } = req.body;
    const entry = await FarmerEntry.findById(req.params.id);

    if (!entry) {
      return res.status(404).json({ message: "Entry not found" });
    }

    entry.unripe = unripe;
    entry.underRipe = underRipe;
    entry.waste = waste;
    entry.longStalk = longStalk;
    entry.status = "Grading";
    entry.updatedAt = new Date();

    await entry.save();

    io.emit("entryUpdated", entry);
    res.json(entry);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.put("/api/entries/:id/cluster", async (req, res) => {
  try {
    const { cluster } = req.body;
    const entry = await FarmerEntry.findById(req.params.id);

    if (!entry) {
      return res.status(404).json({ message: "Entry not found" });
    }

    entry.cluster = cluster;
    entry.status = "Weight Added";
    entry.updatedAt = new Date();

    await entry.save();

    io.emit("entryUpdated", entry);
    res.json(entry);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.put("/api/entries/:id/weight", async (req, res) => {
  try {
    const { weight } = req.body;
    const entry = await FarmerEntry.findById(req.params.id);

    if (!entry) {
      return res.status(404).json({ message: "Entry not found" });
    }

    entry.weight = weight;
    entry.status = "Complete";
    entry.updatedAt = new Date();

    await entry.save();

    io.emit("entryUpdated", entry);
    res.json(entry);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.delete("/api/entries/:id", async (req, res) => {
  try {
    const entry = await FarmerEntry.findByIdAndDelete(req.params.id);

    if (!entry) {
      return res.status(404).json({ message: "Entry not found" });
    }

    io.emit("entryDeleted", req.params.id);
    res.json({ message: "Entry deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

app.get("/api/export", async (req, res) => {
  try {
    const entries = await FarmerEntry.find().sort({ createdAt: -1 });

    const data = entries.map((entry) => ({
      "Farmer Code": entry.farmerCode,
      Unripe: entry.unripe,
      "Under Ripe": entry.underRipe,
      Waste: entry.waste,
      "Long Stalk": entry.longStalk,
      "Weight (kg)": entry.weight,
      Cluster: entry.cluster,
      Status: entry.status,
      Created: entry.createdAt.toLocaleDateString(),
    }));

    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.json_to_sheet(data);
    xlsx.utils.book_append_sheet(workbook, worksheet, "Palm Fruit Collection");

    const buffer = xlsx.write(workbook, { type: "buffer", bookType: "xlsx" });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="palm_fruit_collection.xlsx"'
    );

    res.send(buffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
