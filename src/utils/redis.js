const { createClient } = require('redis');

class RedisClient {
  constructor() {
    this.client = null;
    this.isConnected = false;
  }

  async connect() {
    try {
      this.client = createClient({
        url: `redis://${process.env.REDIS_HOST || 'localhost'}:${process.env.REDIS_PORT || 6379}`
      });

      this.client.on('error', (err) => {
        console.error('Redis Client Error:', err);
      });

      this.client.on('connect', () => {
        console.log('Redis Client Connected');
      });

      this.client.on('ready', () => {
        console.log('Redis Client Ready');
        this.isConnected = true;
      });

      await this.client.connect();
    } catch (error) {
      console.error('Failed to connect to Redis:', error);
      throw error;
    }
  }

  async disconnect() {
    if (this.client) {
      await this.client.disconnect();
      this.isConnected = false;
    }
  }

  async set(key, value, ttl = 600) {
    if (!this.isConnected) return null;
    
    try {
      const serializedValue = JSON.stringify(value);
      await this.client.setEx(key, ttl, serializedValue);
      return true;
    } catch (error) {
      console.error('Redis SET error:', error);
      return null;
    }
  }

  async get(key) {
    if (!this.isConnected) return null;
    
    try {
      const value = await this.client.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      console.error('Redis GET error:', error);
      return null;
    }
  }

  async del(key) {
    if (!this.isConnected) return null;
    
    try {
      return await this.client.del(key);
    } catch (error) {
      console.error('Redis DEL error:', error);
      return null;
    }
  }

  async delPattern(pattern) {
    if (!this.isConnected) return null;
    
    try {
      const keys = await this.client.keys(pattern);
      if (keys.length > 0) {
        return await this.client.del(keys);
      }
      return 0;
    } catch (error) {
      console.error('Redis DEL PATTERN error:', error);
      return null;
    }
  }

  async exists(key) {
    if (!this.isConnected) return false;
    
    try {
      return await this.client.exists(key);
    } catch (error) {
      console.error('Redis EXISTS error:', error);
      return false;
    }
  }

  async flushAll() {
    if (!this.isConnected) return null;
    
    try {
      return await this.client.flushAll();
    } catch (error) {
      console.error('Redis FLUSHALL error:', error);
      return null;
    }
  }

  async getStats() {
    if (!this.isConnected) return null;
    
    try {
      const info = await this.client.info();
      const lines = info.split('\r\n');
      const stats = {};
      
      lines.forEach(line => {
        if (line.includes(':')) {
          const [key, value] = line.split(':');
          stats[key] = value;
        }
      });
      
      return {
        memory: {
          used: stats['used_memory_human'],
          peak: stats['used_memory_peak_human'],
          rss: stats['used_memory_rss_human']
        },
        keyspace: {
          keys: stats['db0'] ? stats['db0'].split(',')[0] : '0 keys',
          expires: stats['db0'] ? stats['db0'].split(',')[1] : '0 expires'
        },
        stats: {
          hits: stats['keyspace_hits'],
          misses: stats['keyspace_misses'],
          hitRate: stats['keyspace_hits'] && stats['keyspace_misses'] 
            ? (parseInt(stats['keyspace_hits']) / (parseInt(stats['keyspace_hits']) + parseInt(stats['keyspace_misses'])) * 100).toFixed(2) + '%'
            : '0%'
        }
      };
    } catch (error) {
      console.error('Redis STATS error:', error);
      return null;
    }
  }
}

module.exports = new RedisClient();