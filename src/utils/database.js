const { Pool } = require('pg');

class Database {
  constructor() {
    this.pool = null;
    this.isConnected = false;
  }

  async connect() {
    try {
      this.pool = new Pool({
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT || 5432,
        database: process.env.DB_NAME || 'poc_app',
        user: process.env.DB_USER || 'poc_user',
        password: process.env.DB_PASSWORD || 'poc_password',
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 2000,
      });

      // Test connection
      const client = await this.pool.connect();
      client.release();
      
      this.isConnected = true;
      console.log('Database connected successfully');
    } catch (error) {
      console.error('Database connection failed:', error);
      throw error;
    }
  }

  async disconnect() {
    if (this.pool) {
      await this.pool.end();
      this.isConnected = false;
      console.log('Database disconnected');
    }
  }

  async query(text, params) {
    if (!this.isConnected) {
      throw new Error('Database not connected');
    }
    
    try {
      const start = Date.now();
      const result = await this.pool.query(text, params);
      const duration = Date.now() - start;
      
      console.log('Executed query', { text, duration, rows: result.rowCount });
      return result;
    } catch (error) {
      console.error('Database query error:', error);
      throw error;
    }
  }

  async getUserById(id) {
    const result = await this.query(
      'SELECT id, username, email, full_name, created_at, updated_at FROM users WHERE id = $1',
      [id]
    );
    return result.rows[0];
  }

  async getUserByUsername(username) {
    const result = await this.query(
      'SELECT id, username, email, full_name, created_at, updated_at FROM users WHERE username = $1',
      [username]
    );
    return result.rows[0];
  }

  async getAllUsers(limit = 10, offset = 0) {
    const result = await this.query(
      'SELECT id, username, email, full_name, created_at, updated_at FROM users ORDER BY created_at DESC LIMIT $1 OFFSET $2',
      [limit, offset]
    );
    return result.rows;
  }

  async createUser(username, email, full_name) {
    const result = await this.query(
      'INSERT INTO users (username, email, full_name) VALUES ($1, $2, $3) RETURNING id, username, email, full_name, created_at, updated_at',
      [username, email, full_name]
    );
    return result.rows[0];
  }

  async updateUser(id, updates) {
    const fields = Object.keys(updates);
    const values = Object.values(updates);
    const setClause = fields.map((field, index) => `${field} = $${index + 2}`).join(', ');
    
    const result = await this.query(
      `UPDATE users SET ${setClause} WHERE id = $1 RETURNING id, username, email, full_name, created_at, updated_at`,
      [id, ...values]
    );
    return result.rows[0];
  }

  async deleteUser(id) {
    const result = await this.query(
      'DELETE FROM users WHERE id = $1 RETURNING id',
      [id]
    );
    return result.rowCount > 0;
  }

  async getUserActivity(userId, limit = 10) {
    const result = await this.query(
      'SELECT id, user_id, action, details, created_at FROM user_activity WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
      [userId, limit]
    );
    return result.rows;
  }

  async createUserActivity(userId, action, details = null) {
    const result = await this.query(
      'INSERT INTO user_activity (user_id, action, details) VALUES ($1, $2, $3) RETURNING id, user_id, action, details, created_at',
      [userId, action, details]
    );
    return result.rows[0];
  }

  async getUserStats() {
    const result = await this.query(`
      SELECT 
        (SELECT COUNT(*) FROM users) as total_users,
        (SELECT COUNT(*) FROM user_activity) as total_activity,
        (SELECT COUNT(DISTINCT user_id) FROM user_activity) as active_users,
        (SELECT action, COUNT(*) as count FROM user_activity GROUP BY action ORDER BY count DESC LIMIT 5) as top_actions
    `);
    return result.rows[0];
  }

  async getDatabaseStats() {
    const result = await this.query(`
      SELECT 
        (SELECT COUNT(*) FROM pg_stat_activity WHERE state = 'active') as active_connections,
        (SELECT pg_size_pretty(pg_database_size(current_database()))) as database_size,
        (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public') as total_tables
    `);
    return result.rows[0];
  }
}

module.exports = new Database();