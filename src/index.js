require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const database = require('./utils/database');
const redis = require('./utils/redis');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan('combined'));

// Cache configuration
const CACHE_TTL = {
  USER: 600,      // 10 minutes
  STATS: 300,     // 5 minutes
  ACTIVITY: 180   // 3 minutes
};

// Routes

// Health check endpoint
app.get('/health', async (req, res) => {
  try {
    const dbStats = await database.getDatabaseStats();
    const redisStats = await redis.getStats();
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        database: {
          status: 'connected',
          stats: dbStats
        },
        redis: {
          status: redis.isConnected ? 'connected' : 'disconnected',
          stats: redisStats
        }
      }
    });
  } catch (error) {
    res.status(503).json({
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Get all users (with caching)
app.get('/api/users', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const offset = parseInt(req.query.offset) || 0;
    const cacheKey = `users:${limit}:${offset}`;

    // Try to get from cache first
    let users = await redis.get(cacheKey);
    
    if (users) {
      console.log('Cache HIT for users');
      return res.json({
        data: users,
        source: 'cache',
        cached: true
      });
    }

    console.log('Cache MISS for users, querying database');
    users = await database.getAllUsers(limit, offset);
    
    // Cache the result
    await redis.set(cacheKey, users, CACHE_TTL.USER);
    
    res.json({
      data: users,
      source: 'database',
      cached: false
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user by ID (with caching)
app.get('/api/users/:id', async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const cacheKey = `user:${userId}`;

    // Try to get from cache first
    let user = await redis.get(cacheKey);
    
    if (user) {
      console.log('Cache HIT for user', userId);
      return res.json({
        data: user,
        source: 'cache',
        cached: true
      });
    }

    console.log('Cache MISS for user', userId, ', querying database');
    user = await database.getUserById(userId);
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Cache the result
    await redis.set(cacheKey, user, CACHE_TTL.USER);
    
    res.json({
      data: user,
      source: 'database',
      cached: false
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user by username (with caching)
app.get('/api/users/username/:username', async (req, res) => {
  try {
    const username = req.params.username;
    const cacheKey = `user:username:${username}`;

    // Try to get from cache first
    let user = await redis.get(cacheKey);
    
    if (user) {
      console.log('Cache HIT for username', username);
      return res.json({
        data: user,
        source: 'cache',
        cached: true
      });
    }

    console.log('Cache MISS for username', username, ', querying database');
    user = await database.getUserByUsername(username);
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Cache the result
    await redis.set(cacheKey, user, CACHE_TTL.USER);
    
    res.json({
      data: user,
      source: 'database',
      cached: false
    });
  } catch (error) {
    console.error('Error fetching user by username:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create user
app.post('/api/users', async (req, res) => {
  try {
    const { username, email, full_name } = req.body;
    
    if (!username || !email || !full_name) {
      return res.status(400).json({ error: 'Missing required fields: username, email, full_name' });
    }

    const user = await database.createUser(username, email, full_name);
    
    // Invalidate related cache
    await redis.delPattern('users:*');
    
    // Log activity
    await database.createUserActivity(user.id, 'create_user', `Created user: ${username}`);
    
    res.status(201).json({
      data: user,
      message: 'User created successfully'
    });
  } catch (error) {
    console.error('Error creating user:', error);
    if (error.code === '23505') { // PostgreSQL unique constraint violation
      return res.status(409).json({ error: 'Username or email already exists' });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update user
app.put('/api/users/:id', async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const updates = req.body;
    
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No updates provided' });
    }

    const user = await database.updateUser(userId, updates);
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Invalidate related cache
    await redis.delPattern(`user:${userId}`);
    await redis.delPattern('users:*');
    
    // Log activity
    await database.createUserActivity(user.id, 'update_user', `Updated user: ${user.username}`);
    
    res.json({
      data: user,
      message: 'User updated successfully'
    });
  } catch (error) {
    console.error('Error updating user:', error);
    if (error.code === '23505') { // PostgreSQL unique constraint violation
      return res.status(409).json({ error: 'Username or email already exists' });
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete user
app.delete('/api/users/:id', async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    
    const deleted = await database.deleteUser(userId);
    
    if (!deleted) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Invalidate related cache
    await redis.delPattern(`user:${userId}`);
    await redis.delPattern('users:*');
    
    // Log activity
    await database.createUserActivity(userId, 'delete_user', `Deleted user with ID: ${userId}`);
    
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user activity
app.get('/api/users/:id/activity', async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const limit = parseInt(req.query.limit) || 10;
    const cacheKey = `activity:${userId}:${limit}`;

    // Try to get from cache first
    let activity = await redis.get(cacheKey);
    
    if (activity) {
      console.log('Cache HIT for user activity', userId);
      return res.json({
        data: activity,
        source: 'cache',
        cached: true
      });
    }

    console.log('Cache MISS for user activity', userId, ', querying database');
    activity = await database.getUserActivity(userId, limit);
    
    // Cache the result
    await redis.set(cacheKey, activity, CACHE_TTL.ACTIVITY);
    
    res.json({
      data: activity,
      source: 'database',
      cached: false
    });
  } catch (error) {
    console.error('Error fetching user activity:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Add user activity
app.post('/api/users/:id/activity', async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    const { action, details } = req.body;
    
    if (!action) {
      return res.status(400).json({ error: 'Action is required' });
    }

    const activity = await database.createUserActivity(userId, action, details);
    
    // Invalidate related cache
    await redis.delPattern(`activity:${userId}:*`);
    
    res.status(201).json({
      data: activity,
      message: 'Activity logged successfully'
    });
  } catch (error) {
    console.error('Error creating user activity:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get application statistics
app.get('/api/stats', async (req, res) => {
  try {
    const cacheKey = 'stats:app';
    
    // Try to get from cache first
    let stats = await redis.get(cacheKey);
    
    if (stats) {
      console.log('Cache HIT for stats');
      return res.json({
        data: stats,
        source: 'cache',
        cached: true
      });
    }

    console.log('Cache MISS for stats, querying database');
    const dbStats = await database.getUserStats();
    const redisStats = await redis.getStats();
    
    stats = {
      database: dbStats,
      redis: redisStats
    };
    
    // Cache the result
    await redis.set(cacheKey, stats, CACHE_TTL.STATS);
    
    res.json({
      data: stats,
      source: 'database',
      cached: false
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Cache management endpoints

// Clear all cache
app.delete('/api/cache/clear', async (req, res) => {
  try {
    const result = await redis.flushAll();
    res.json({ message: 'Cache cleared successfully', result });
  } catch (error) {
    console.error('Error clearing cache:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get cache statistics
app.get('/api/cache/stats', async (req, res) => {
  try {
    const stats = await redis.getStats();
    res.json({ data: stats });
  } catch (error) {
    console.error('Error fetching cache stats:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Start server
async function startServer() {
  try {
    // Connect to database
    await database.connect();
    
    // Connect to Redis
    await redis.connect();
    
    // Start HTTP server
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`Health check: http://localhost:${PORT}/health`);
      console.log(`API docs: http://localhost:${PORT}/api`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down gracefully');
  await database.disconnect();
  await redis.disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down gracefully');
  await database.disconnect();
  await redis.disconnect();
  process.exit(0);
});

// Start the server
startServer();