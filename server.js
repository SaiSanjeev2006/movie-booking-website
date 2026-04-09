const express = require('express');
const mongoose = require('mongoose');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const MongoStore = require('connect-mongo');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGO_URI = 'mongodb+srv://sanjeev:1234@cluster0.5glwo4d.mongodb.net/?appName=Cluster0';

// ─── MongoDB Models ───────────────────────────────────────────────────────────

const userSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true },
  password: String,
  createdAt: { type: Date, default: Date.now }
});
const User = mongoose.model('User', userSchema);

const movieSchema = new mongoose.Schema({
  title: String,
  genre: String,
  duration: Number,
  rating: Number,
  description: String,
  poster: String,
  language: String,
  releaseDate: Date,
  status: { type: String, default: 'active' }
});
const Movie = mongoose.model('Movie', movieSchema);

const showtimeSchema = new mongoose.Schema({
  movieId: { type: mongoose.Schema.Types.ObjectId, ref: 'Movie' },
  date: String,
  time: String,
  hall: String,
  totalSeats: { type: Number, default: 100 },
  bookedSeats: [String],
  price: Number
});
const Showtime = mongoose.model('Showtime', showtimeSchema);

const bookingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  movieId: { type: mongoose.Schema.Types.ObjectId, ref: 'Movie' },
  showtimeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Showtime' },
  seats: [String],
  totalAmount: Number,
  status: { type: String, default: 'confirmed' },
  bookedAt: { type: Date, default: Date.now }
});
const Booking = mongoose.model('Booking', bookingSchema);

// ─── Middleware ───────────────────────────────────────────────────────────────

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: 'movieapp_secret_2024',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: MONGO_URI }),
  cookie: {
    maxAge: 10 * 60 * 1000, // 10 minutes
    httpOnly: true
  }
}));

// Auth middleware
const requireAuth = (req, res, next) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Please login first' });
  next();
};

// ─── Auth Routes ──────────────────────────────────────────────────────────────

app.post('/api/signup', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.json({ success: false, message: 'All fields required' });
    const exists = await User.findOne({ email });
    if (exists) return res.json({ success: false, message: 'Email already registered' });
    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashed });
    req.session.userId = user._id;
    req.session.userName = user.name;
    res.json({ success: true, name: user.name });
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.json({ success: false, message: 'User not found' });
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.json({ success: false, message: 'Invalid password' });
    req.session.userId = user._id;
    req.session.userName = user.name;
    res.json({ success: true, name: user.name });
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

app.get('/api/session', (req, res) => {
  if (req.session.userId) {
    res.json({ loggedIn: true, name: req.session.userName, userId: req.session.userId });
  } else {
    res.json({ loggedIn: false });
  }
});

// ─── Movie Routes ─────────────────────────────────────────────────────────────

app.get('/api/movies', async (req, res) => {
  const { genre, search } = req.query;
  let filter = { status: 'active' };
  if (genre && genre !== 'All') filter.genre = genre;
  if (search) filter.title = { $regex: search, $options: 'i' };
  const movies = await Movie.find(filter);
  res.json(movies);
});

app.get('/api/movies/:id', async (req, res) => {
  const movie = await Movie.findById(req.params.id);
  res.json(movie);
});

// ─── Showtime Routes ──────────────────────────────────────────────────────────

app.get('/api/showtimes/:movieId', async (req, res) => {
  const showtimes = await Showtime.find({ movieId: req.params.movieId });
  res.json(showtimes);
});

app.get('/api/showtime/:id', async (req, res) => {
  const st = await Showtime.findById(req.params.id).populate('movieId');
  res.json(st);
});

// ─── Booking Routes ───────────────────────────────────────────────────────────

app.post('/api/book', requireAuth, async (req, res) => {
  try {
    const { showtimeId, seats } = req.body;
    if (!seats || seats.length === 0) return res.json({ success: false, message: 'Select at least one seat' });
    const showtime = await Showtime.findById(showtimeId);
    if (!showtime) return res.json({ success: false, message: 'Showtime not found' });

    // Check seat availability
    const conflict = seats.filter(s => showtime.bookedSeats.includes(s));
    if (conflict.length > 0) return res.json({ success: false, message: `Seats ${conflict.join(', ')} already booked` });

    // Update showtime booked seats
    await Showtime.findByIdAndUpdate(showtimeId, {
      $push: { bookedSeats: { $each: seats } }
    });

    const totalAmount = seats.length * showtime.price;
    const booking = await Booking.create({
      userId: req.session.userId,
      movieId: showtime.movieId,
      showtimeId,
      seats,
      totalAmount
    });

    res.json({ success: true, bookingId: booking._id, totalAmount });
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

app.get('/api/bookings', requireAuth, async (req, res) => {
  const bookings = await Booking.find({ userId: req.session.userId })
    .populate('movieId')
    .populate('showtimeId')
    .sort({ bookedAt: -1 });
  res.json(bookings);
});

app.get('/api/booking/:id', requireAuth, async (req, res) => {
  const booking = await Booking.findById(req.params.id)
    .populate('movieId')
    .populate('showtimeId');
  res.json(booking);
});

app.patch('/api/booking/:id/cancel', requireAuth, async (req, res) => {
  try {
    const booking = await Booking.findOne({ _id: req.params.id, userId: req.session.userId });
    if (!booking) return res.json({ success: false, message: 'Booking not found' });
    if (booking.status === 'cancelled') return res.json({ success: false, message: 'Already cancelled' });

    // Free up seats
    await Showtime.findByIdAndUpdate(booking.showtimeId, {
      $pull: { bookedSeats: { $in: booking.seats } }
    });
    await Booking.findByIdAndUpdate(req.params.id, { status: 'cancelled' });
    res.json({ success: true });
  } catch (e) {
    res.json({ success: false, message: e.message });
  }
});

// ─── Seed Data ────────────────────────────────────────────────────────────────

async function seedData() {
  const count = await Movie.countDocuments();
  if (count > 0) return;

  const movies = await Movie.insertMany([
    { title: 'Interstellar', genre: 'Sci-Fi', duration: 169, rating: 8.6, description: 'A team of explorers travel through a wormhole in space in an attempt to ensure humanity\'s survival.', poster: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=400&h=600&fit=crop', language: 'English', releaseDate: new Date('2014-11-07') },
    { title: 'The Dark Knight', genre: 'Action', duration: 152, rating: 9.0, description: 'Batman faces the Joker, a criminal mastermind who wants to plunge Gotham City into anarchy.', poster: 'https://images.unsplash.com/photo-1478720568477-152d9b164e26?w=400&h=600&fit=crop', language: 'English', releaseDate: new Date('2008-07-18') },
    { title: 'Inception', genre: 'Thriller', duration: 148, rating: 8.8, description: 'A thief who steals corporate secrets through dream-sharing technology is given a task to plant an idea.', poster: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=400&h=600&fit=crop', language: 'English', releaseDate: new Date('2010-07-16') },
    { title: 'Avatar: The Way of Water', genre: 'Sci-Fi', duration: 192, rating: 7.6, description: 'Jake Sully and Neytiri fight to keep their family together against the forces threatening their home.', poster: 'https://images.unsplash.com/photo-1606041008023-472dfb5e530f?w=400&h=600&fit=crop', language: 'English', releaseDate: new Date('2022-12-16') },
    { title: 'RRR', genre: 'Action', duration: 187, rating: 7.9, description: 'A fictitious story about two Indian revolutionaries and their struggle against British rule.', poster: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=400&h=600&fit=crop', language: 'Telugu', releaseDate: new Date('2022-03-25') },
    { title: 'The Shawshank Redemption', genre: 'Drama', duration: 142, rating: 9.3, description: 'Two imprisoned men bond over a number of years, finding solace and eventual redemption through decency.', poster: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=400&h=600&fit=crop', language: 'English', releaseDate: new Date('1994-09-23') }
  ]);

  const dates = ['2024-12-20', '2024-12-21', '2024-12-22'];
  const times = ['10:00 AM', '1:30 PM', '4:00 PM', '7:30 PM', '10:00 PM'];
  const halls = ['Hall A', 'Hall B', 'Hall C'];

  for (const movie of movies) {
    for (let d = 0; d < 3; d++) {
      for (let t = 0; t < 3; t++) {
        await Showtime.create({
          movieId: movie._id,
          date: dates[d],
          time: times[t],
          hall: halls[Math.floor(Math.random() * 3)],
          price: [150, 180, 200, 220][Math.floor(Math.random() * 4)],
          bookedSeats: []
        });
      }
    }
  }
}

// ─── Connect & Start ──────────────────────────────────────────────────────────

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log('✅ MongoDB connected');
    await seedData();
    app.listen(PORT, () => console.log(`🎬 Server running at http://localhost:${PORT}`));
  })
  .catch(err => console.error('MongoDB error:', err));