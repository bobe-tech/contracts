// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title MockUSDT
 * @dev Mock USDT token for testing purposes on BSC Testnet with faucet functionality
 * @notice This contract is for testing only, not for production use
 */
contract MockUSDT is ERC20, Ownable {
    uint8 private constant _DECIMALS = 18;
    uint256 private constant INITIAL_SUPPLY = 1_000_000_000 * 10 ** 18; // 1 billion tokens
    
    // Faucet configuration
    uint256 public faucetAmount = 1000 * 10 ** 18; // 1000 USDT per claim
    uint256 public claimCooldownHours = 24; // 24 hours between claims
    uint256 public maxClaimsPerAddress = 100; // Maximum 100 claims per address
    
    // User claim information
    struct ClaimInfo {
        uint256 lastClaimTime;
        uint256 totalClaimed;
        uint256 claimCount;
    }
    
    mapping(address => ClaimInfo) public claimInfo;
    
    // Events
    event FaucetClaimed(address indexed user, uint256 amount, uint256 timestamp);
    event FaucetAmountUpdated(uint256 oldAmount, uint256 newAmount);
    event ClaimCooldownUpdated(uint256 oldHours, uint256 newHours);
    event MaxClaimsUpdated(uint256 oldMaxClaims, uint256 newMaxClaims);

    constructor() ERC20("Tether USD", "USDT") Ownable(msg.sender) {
        _mint(msg.sender, INITIAL_SUPPLY);
    }

    /**
     * @dev Returns the number of decimals used to get its user representation.
     * USDT on mainnet uses 18 decimals on BSC
     */
    function decimals() public pure override returns (uint8) {
        return _DECIMALS;
    }

    /**
     * @dev Mint new tokens (only for testing)
     * @param to Address to mint tokens to
     * @param amount Amount of tokens to mint
     */
    function mint(address to, uint256 amount) public onlyOwner {
        _mint(to, amount);
    }

    /**
     * @dev Faucet function for testing - get tokens with time and count restrictions
     */
    function faucet() public {
        ClaimInfo storage userInfo = claimInfo[msg.sender];
        
        // Check if user has reached maximum claims
        require(userInfo.claimCount < maxClaimsPerAddress, "Maximum claims reached");
        
        // Check cooldown period
        if (userInfo.lastClaimTime > 0) {
            uint256 timeSinceLastClaim = block.timestamp - userInfo.lastClaimTime;
            uint256 cooldownSeconds = claimCooldownHours * 3600;
            require(timeSinceLastClaim >= cooldownSeconds, "Cooldown period not passed");
        }
        
        // Update user info
        userInfo.lastClaimTime = block.timestamp;
        userInfo.totalClaimed += faucetAmount;
        userInfo.claimCount += 1;
        
        // Mint tokens
        _mint(msg.sender, faucetAmount);
        
        emit FaucetClaimed(msg.sender, faucetAmount, block.timestamp);
    }
    
    /**
     * @dev Check if an address can claim tokens
     * @param user Address to check
     * @return bool Whether the user can claim
     */
    function canClaim(address user) public view returns (bool) {
        ClaimInfo memory userInfo = claimInfo[user];
        
        // Check maximum claims
        if (userInfo.claimCount >= maxClaimsPerAddress) {
            return false;
        }
        
        // Check cooldown
        if (userInfo.lastClaimTime > 0) {
            uint256 timeSinceLastClaim = block.timestamp - userInfo.lastClaimTime;
            uint256 cooldownSeconds = claimCooldownHours * 3600;
            if (timeSinceLastClaim < cooldownSeconds) {
                return false;
            }
        }
        
        return true;
    }
    
    /**
     * @dev Get time until next claim in seconds
     * @param user Address to check
     * @return uint256 Seconds until next claim (0 if can claim now)
     */
    function getTimeUntilNextClaim(address user) public view returns (uint256) {
        ClaimInfo memory userInfo = claimInfo[user];
        
        // If never claimed or can claim now
        if (userInfo.lastClaimTime == 0 || userInfo.claimCount >= maxClaimsPerAddress) {
            return 0;
        }
        
        uint256 timeSinceLastClaim = block.timestamp - userInfo.lastClaimTime;
        uint256 cooldownSeconds = claimCooldownHours * 3600;
        
        if (timeSinceLastClaim >= cooldownSeconds) {
            return 0;
        }
        
        return cooldownSeconds - timeSinceLastClaim;
    }
    
    /**
     * @dev Get claim information for an address
     * @param user Address to check
     * @return lastClaimTime Last claim timestamp
     * @return totalClaimed Total amount claimed
     * @return claimCount Number of claims made
     * @return timeUntilNextClaim Seconds until next claim (0 if can claim now)
     */
    function getClaimInfo(address user) public view returns (
        uint256 lastClaimTime,
        uint256 totalClaimed,
        uint256 claimCount,
        uint256 timeUntilNextClaim
    ) {
        ClaimInfo memory userInfo = claimInfo[user];
        uint256 timeUntil = getTimeUntilNextClaim(user);
        return (userInfo.lastClaimTime, userInfo.totalClaimed, userInfo.claimCount, timeUntil);
    }
    
    /**
     * @dev Get current faucet configuration
     * @return amount Amount per claim
     * @return cooldownHours Hours between claims
     * @return maxClaims Maximum claims per address
     */
    function getFaucetConfig() public view returns (
        uint256 amount,
        uint256 cooldownHours,
        uint256 maxClaims
    ) {
        return (faucetAmount, claimCooldownHours, maxClaimsPerAddress);
    }
    
    /**
     * @dev Set faucet amount per claim (only owner)
     * @param newAmount New amount per claim
     */
    function setFaucetAmount(uint256 newAmount) public onlyOwner {
        require(newAmount > 0, "Amount must be greater than 0");
        uint256 oldAmount = faucetAmount;
        faucetAmount = newAmount;
        emit FaucetAmountUpdated(oldAmount, newAmount);
    }
    
    /**
     * @dev Set claim cooldown in hours (only owner)
     * @param newHours New cooldown period in hours
     */
    function setClaimCooldownHours(uint256 newHours) public onlyOwner {
        require(newHours > 0, "Cooldown must be greater than 0");
        uint256 oldHours = claimCooldownHours;
        claimCooldownHours = newHours;
        emit ClaimCooldownUpdated(oldHours, newHours);
    }
    
    /**
     * @dev Set maximum claims per address (only owner)
     * @param newMaxClaims New maximum number of claims
     */
    function setMaxClaimsPerAddress(uint256 newMaxClaims) public onlyOwner {
        require(newMaxClaims > 0, "Max claims must be greater than 0");
        uint256 oldMaxClaims = maxClaimsPerAddress;
        maxClaimsPerAddress = newMaxClaims;
        emit MaxClaimsUpdated(oldMaxClaims, newMaxClaims);
    }
}
