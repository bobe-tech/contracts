const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("MockUSDT", function () {
  let mockUsdt;
  let owner;
  let user1;
  let user2;
  const INITIAL_SUPPLY = ethers.parseEther("1000000000"); // 1 billion
  const DEFAULT_FAUCET_AMOUNT = ethers.parseEther("1000"); // 1000 USDT
  const DEFAULT_COOLDOWN_HOURS = 24;
  const DEFAULT_MAX_CLAIMS = 100;

  beforeEach(async function () {
    // Get signers
    [owner, user1, user2] = await ethers.getSigners();
    
    // Deploy MockUSDT
    const MockUSDT = await ethers.getContractFactory("MockUSDT");
    mockUsdt = await MockUSDT.deploy();
    await mockUsdt.deploymentTransaction().wait();
  });

  describe("Deployment", function () {
    it("Should deploy with correct initial values", async function () {
      expect(await mockUsdt.name()).to.equal("Tether USD");
      expect(await mockUsdt.symbol()).to.equal("USDT");
      expect(await mockUsdt.decimals()).to.equal(18);
      expect(await mockUsdt.totalSupply()).to.equal(INITIAL_SUPPLY);
      expect(await mockUsdt.balanceOf(owner.address)).to.equal(INITIAL_SUPPLY);
    });

    it("Should have correct default faucet configuration", async function () {
      const config = await mockUsdt.getFaucetConfig();
      expect(config.amount).to.equal(DEFAULT_FAUCET_AMOUNT);
      expect(config.cooldownHours).to.equal(DEFAULT_COOLDOWN_HOURS);
      expect(config.maxClaims).to.equal(DEFAULT_MAX_CLAIMS);
    });
  });

  describe("Faucet functionality", function () {
    it("Should allow first claim without restrictions", async function () {
      const initialBalance = await mockUsdt.balanceOf(user1.address);
      
      const tx = await mockUsdt.connect(user1).faucet();
      const receipt = await tx.wait();
      const event = receipt.logs.find(log => {
        try {
          const parsed = mockUsdt.interface.parseLog(log);
          return parsed.name === "FaucetClaimed";
        } catch {
          return false;
        }
      });
      
      expect(event).to.not.be.undefined;
      const parsedEvent = mockUsdt.interface.parseLog(event);
      expect(parsedEvent.args[0]).to.equal(user1.address);
      expect(parsedEvent.args[1]).to.equal(DEFAULT_FAUCET_AMOUNT);
      
      expect(await mockUsdt.balanceOf(user1.address)).to.equal(
        initialBalance + DEFAULT_FAUCET_AMOUNT
      );
      
      const claimInfo = await mockUsdt.getClaimInfo(user1.address);
      expect(claimInfo.totalClaimed).to.equal(DEFAULT_FAUCET_AMOUNT);
      expect(claimInfo.claimCount).to.equal(1);
    });

    it("Should enforce cooldown period", async function () {
      // First claim
      await mockUsdt.connect(user1).faucet();
      
      // Try to claim again immediately
      await expect(mockUsdt.connect(user1).faucet())
        .to.be.revertedWith("Cooldown period not passed");
      
      // Move time forward by 23 hours (not enough)
      await time.increase(23 * 3600);
      await expect(mockUsdt.connect(user1).faucet())
        .to.be.revertedWith("Cooldown period not passed");
      
      // Move time forward by 1 more hour (total 24 hours)
      await time.increase(1 * 3600);
      
      // Should succeed now
      await expect(mockUsdt.connect(user1).faucet())
        .to.emit(mockUsdt, "FaucetClaimed");
      
      const claimInfo = await mockUsdt.getClaimInfo(user1.address);
      expect(claimInfo.totalClaimed).to.equal(DEFAULT_FAUCET_AMOUNT * 2n);
      expect(claimInfo.claimCount).to.equal(2);
    });

    it("Should enforce maximum claims limit", async function () {
      // Set max claims to 3 for faster testing
      await mockUsdt.setMaxClaimsPerAddress(3);
      
      // Make 3 claims
      for (let i = 0; i < 3; i++) {
        await mockUsdt.connect(user1).faucet();
        if (i < 2) {
          await time.increase(24 * 3600); // Wait 24 hours between claims
        }
      }
      
      // Try to make 4th claim
      await time.increase(24 * 3600);
      await expect(mockUsdt.connect(user1).faucet())
        .to.be.revertedWith("Maximum claims reached");
      
      const claimInfo = await mockUsdt.getClaimInfo(user1.address);
      expect(claimInfo.claimCount).to.equal(3);
      expect(claimInfo.totalClaimed).to.equal(DEFAULT_FAUCET_AMOUNT * 3n);
    });

    it("Should track claims independently per user", async function () {
      // User1 claims
      await mockUsdt.connect(user1).faucet();
      
      // User2 can claim immediately
      await expect(mockUsdt.connect(user2).faucet())
        .to.emit(mockUsdt, "FaucetClaimed");
      
      const user1Info = await mockUsdt.getClaimInfo(user1.address);
      const user2Info = await mockUsdt.getClaimInfo(user2.address);
      
      expect(user1Info.claimCount).to.equal(1);
      expect(user2Info.claimCount).to.equal(1);
    });
  });

  describe("Helper functions", function () {
    it("Should correctly report canClaim status", async function () {
      // Can claim initially
      expect(await mockUsdt.canClaim(user1.address)).to.be.true;
      
      // Cannot claim immediately after claiming
      await mockUsdt.connect(user1).faucet();
      expect(await mockUsdt.canClaim(user1.address)).to.be.false;
      
      // Can claim after cooldown
      await time.increase(24 * 3600);
      expect(await mockUsdt.canClaim(user1.address)).to.be.true;
      
      // Cannot claim after reaching max
      await mockUsdt.setMaxClaimsPerAddress(1);
      expect(await mockUsdt.canClaim(user1.address)).to.be.false;
    });

    it("Should correctly calculate time until next claim", async function () {
      // Initially should be 0
      expect(await mockUsdt.getTimeUntilNextClaim(user1.address)).to.equal(0);
      
      // After claim, should be ~24 hours
      await mockUsdt.connect(user1).faucet();
      let timeUntilNext = await mockUsdt.getTimeUntilNextClaim(user1.address);
      expect(timeUntilNext).to.be.closeTo(24 * 3600, 5);
      
      // After 10 hours, should be ~14 hours
      await time.increase(10 * 3600);
      timeUntilNext = await mockUsdt.getTimeUntilNextClaim(user1.address);
      expect(timeUntilNext).to.be.closeTo(14 * 3600, 5);
      
      // After 24 hours total, should be 0
      await time.increase(14 * 3600);
      expect(await mockUsdt.getTimeUntilNextClaim(user1.address)).to.equal(0);
    });

    it("Should return correct claim info", async function () {
      // Initial state
      let info = await mockUsdt.getClaimInfo(user1.address);
      expect(info.lastClaimTime).to.equal(0);
      expect(info.totalClaimed).to.equal(0);
      expect(info.claimCount).to.equal(0);
      expect(info.timeUntilNextClaim).to.equal(0); // Can claim immediately
      
      // After first claim
      await mockUsdt.connect(user1).faucet();
      const claimTime = await time.latest();
      
      info = await mockUsdt.getClaimInfo(user1.address);
      expect(info.lastClaimTime).to.equal(claimTime);
      expect(info.totalClaimed).to.equal(DEFAULT_FAUCET_AMOUNT);
      expect(info.claimCount).to.equal(1);
      expect(info.timeUntilNextClaim).to.be.closeTo(24 * 3600, 5); // ~24 hours
      
      // After 10 hours
      await time.increase(10 * 3600);
      info = await mockUsdt.getClaimInfo(user1.address);
      expect(info.timeUntilNextClaim).to.be.closeTo(14 * 3600, 5); // ~14 hours left
      
      // After second claim
      await time.increase(14 * 3600);
      await mockUsdt.connect(user1).faucet();
      const secondClaimTime = await time.latest();
      
      info = await mockUsdt.getClaimInfo(user1.address);
      expect(info.lastClaimTime).to.equal(secondClaimTime);
      expect(info.totalClaimed).to.equal(DEFAULT_FAUCET_AMOUNT * 2n);
      expect(info.claimCount).to.equal(2);
      expect(info.timeUntilNextClaim).to.be.closeTo(24 * 3600, 5); // ~24 hours again
    });
  });

  describe("Admin functions", function () {
    it("Should allow owner to update faucet amount", async function () {
      const newAmount = ethers.parseEther("500");
      
      await expect(mockUsdt.setFaucetAmount(newAmount))
        .to.emit(mockUsdt, "FaucetAmountUpdated")
        .withArgs(DEFAULT_FAUCET_AMOUNT, newAmount);
      
      expect(await mockUsdt.faucetAmount()).to.equal(newAmount);
      
      // Test claim with new amount
      await mockUsdt.connect(user1).faucet();
      expect(await mockUsdt.balanceOf(user1.address)).to.equal(newAmount);
    });

    it("Should allow owner to update cooldown hours", async function () {
      const newCooldown = 12; // 12 hours
      
      await expect(mockUsdt.setClaimCooldownHours(newCooldown))
        .to.emit(mockUsdt, "ClaimCooldownUpdated")
        .withArgs(DEFAULT_COOLDOWN_HOURS, newCooldown);
      
      expect(await mockUsdt.claimCooldownHours()).to.equal(newCooldown);
      
      // Test new cooldown
      await mockUsdt.connect(user1).faucet();
      
      // Should fail after 11 hours
      await time.increase(11 * 3600);
      await expect(mockUsdt.connect(user1).faucet())
        .to.be.revertedWith("Cooldown period not passed");
      
      // Should succeed after 12 hours
      await time.increase(1 * 3600);
      await expect(mockUsdt.connect(user1).faucet()).to.not.be.reverted;
    });

    it("Should allow owner to update max claims", async function () {
      const newMaxClaims = 50;
      
      await expect(mockUsdt.setMaxClaimsPerAddress(newMaxClaims))
        .to.emit(mockUsdt, "MaxClaimsUpdated")
        .withArgs(DEFAULT_MAX_CLAIMS, newMaxClaims);
      
      expect(await mockUsdt.maxClaimsPerAddress()).to.equal(newMaxClaims);
    });

    it("Should reject invalid configuration values", async function () {
      await expect(mockUsdt.setFaucetAmount(0))
        .to.be.revertedWith("Amount must be greater than 0");
      
      await expect(mockUsdt.setClaimCooldownHours(0))
        .to.be.revertedWith("Cooldown must be greater than 0");
      
      await expect(mockUsdt.setMaxClaimsPerAddress(0))
        .to.be.revertedWith("Max claims must be greater than 0");
    });

    it("Should only allow owner to update configuration", async function () {
      await expect(mockUsdt.connect(user1).setFaucetAmount(ethers.parseEther("500")))
        .to.be.revertedWithCustomError(mockUsdt, "OwnableUnauthorizedAccount");
      
      await expect(mockUsdt.connect(user1).setClaimCooldownHours(12))
        .to.be.revertedWithCustomError(mockUsdt, "OwnableUnauthorizedAccount");
      
      await expect(mockUsdt.connect(user1).setMaxClaimsPerAddress(50))
        .to.be.revertedWithCustomError(mockUsdt, "OwnableUnauthorizedAccount");
    });
  });

  describe("Owner mint function", function () {
    it("Should allow owner to mint tokens", async function () {
      const mintAmount = ethers.parseEther("10000");
      await mockUsdt.mint(user1.address, mintAmount);
      expect(await mockUsdt.balanceOf(user1.address)).to.equal(mintAmount);
    });

    it("Should only allow owner to mint", async function () {
      await expect(mockUsdt.connect(user1).mint(user2.address, ethers.parseEther("10000")))
        .to.be.revertedWithCustomError(mockUsdt, "OwnableUnauthorizedAccount");
    });
  });

  describe("Maximum total claim calculation", function () {
    it("Should correctly limit total claims to max_claims * faucet_amount", async function () {
      // Set smaller values for testing
      await mockUsdt.setMaxClaimsPerAddress(5);
      await mockUsdt.setFaucetAmount(ethers.parseEther("100"));
      await mockUsdt.setClaimCooldownHours(1); // 1 hour for faster testing
      
      // Make 5 claims
      for (let i = 0; i < 5; i++) {
        await mockUsdt.connect(user1).faucet();
        if (i < 4) {
          await time.increase(3600); // Wait 1 hour
        }
      }
      
      // Check total claimed equals 5 * 100 = 500 USDT
      const claimInfo = await mockUsdt.getClaimInfo(user1.address);
      expect(claimInfo.totalClaimed).to.equal(ethers.parseEther("500"));
      expect(claimInfo.claimCount).to.equal(5);
      
      // Cannot claim more
      await time.increase(3600);
      await expect(mockUsdt.connect(user1).faucet())
        .to.be.revertedWith("Maximum claims reached");
    });
  });
});